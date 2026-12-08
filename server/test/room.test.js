import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { GameError } from '../src/game.js';
import { createRoom } from '../src/room.js';
import { memoryStorage } from './sqlite.js';

const accounts = { 'ticket-alice': { id: 'alice', name: 'Alice' }, 'ticket-bob': { id: 'bob', name: 'Bob' }, 'ticket-carol': { id: 'carol', name: 'Carol' } };

function fakeSocket() {
  let attachment = null;
  const sent = [];
  return {
    sent,
    closed: null,
    send: (text) => sent.push(JSON.parse(text)),
    close(code, reason) {
      this.closed = { code, reason };
    },
    attachment: () => attachment,
    attach: (value) => {
      attachment = value;
    },
    last: (type) => sent.filter((m) => m.type === type).at(-1),
  };
}

function setup() {
  const sockets = [];
  const records = [];
  const room = createRoom({
    storage: memoryStorage(),
    sockets: () => sockets,
    authenticate: async (ticket) => {
      if (!accounts[ticket]) throw new GameError(401, '票證簽章無效');
      return accounts[ticket];
    },
    record: async (summary) => records.push(summary),
    now: () => 1000,
  });
  const connect = async (ticket) => {
    const socket = fakeSocket();
    sockets.push(socket);
    await room.message(socket, JSON.stringify({ type: 'auth', ticket }));
    return socket;
  };
  const send = (socket, body) => room.message(socket, JSON.stringify(body));
  return { room, records, connect, send };
}

async function startedRoom() {
  const ctx = setup();
  await ctx.room.create('g1', accounts['ticket-alice'], 'warrior');
  await ctx.room.join(accounts['ticket-bob'], 'mage');
  return { ...ctx, alice: await ctx.connect('ticket-alice'), bob: await ctx.connect('ticket-bob') };
}

describe('GameRoom', () => {
  it('建立與加入會寫進對局索引；重新加入不再寫', async () => {
    const { room, records } = setup();
    await room.create('g1', accounts['ticket-alice'], 'warrior');
    assert.deepEqual(await room.join(accounts['ticket-bob'], 'mage'), { gameId: 'g1', rejoined: false });
    assert.deepEqual(await room.join(accounts['ticket-bob'], 'mage'), { gameId: 'g1', rejoined: true });
    assert.deepEqual(records.map((r) => [r.status, r.opponentId]), [['waiting', null], ['ready', 'bob']]);
    await assert.rejects(room.create('g1', accounts['ticket-carol'], 'rogue'), /遊戲 ID 重複/);
  });

  it('連線先驗票；成員收到 welcome 與對局，非成員與壞票被關閉', async () => {
    const { alice, connect } = await startedRoom();
    assert.equal(alice.sent[0].type, 'welcome');
    assert.equal(alice.last('state').game.status, 'ready');

    const carol = await connect('ticket-carol');
    assert.deepEqual(carol.last('auth-failed'), { type: 'auth-failed', status: 404, message: '遊戲不存在' });
    assert.equal(carol.closed.code, 4401);
    const forged = await connect('ticket-forged');
    assert.equal(forged.last('auth-failed').status, 401);
  });

  it('未驗票就送指令會被關閉；格式錯誤回 error', async () => {
    const { room } = setup();
    const socket = fakeSocket();
    await room.message(socket, JSON.stringify({ type: 'submit', cardIds: [] }));
    assert.equal(socket.closed.code, 4401);
    const other = fakeSocket();
    await room.message(other, 'not json');
    await room.message(other, 'x'.repeat(5000));
    assert.deepEqual(other.sent, [{ type: 'error', message: '訊息格式錯誤' }, { type: 'error', message: '訊息格式錯誤' }]);
  });

  it('出牌只推給本人，對手只看到 isReady', async () => {
    const { alice, bob, send } = await startedRoom();
    await send(alice, { type: 'submit', cardIds: ['move_forward_1'], requestId: 'r1' });
    assert.deepEqual(alice.last('result'), { type: 'result', requestId: 'r1', ok: true, result: { round: 0 } });
    assert.deepEqual(alice.last('state').ownSelection, { round: 0, cards: ['move_forward_1'] });
    assert.equal(bob.last('state').ownSelection, null);
    assert.equal(bob.last('state').game.players.alice.isReady, true);
    assert.ok(bob.sent.every((m) => m.ownSelection == null && m.game?.players?.alice?.selectedCards === undefined));

    await send(alice, { type: 'submit', cardIds: ['move_forward_1'], requestId: 'r2' });
    assert.deepEqual(alice.last('result'), { type: 'result', requestId: 'r2', ok: false, status: 409, message: '本回合已確認選牌' });
  });

  it('同時送出兩次執行只結算一次', async () => {
    const { alice, bob, send } = await startedRoom();
    await send(alice, { type: 'submit', cardIds: ['move_forward_1'] });
    await send(bob, { type: 'submit', cardIds: ['move_forward_1'] });
    await Promise.all([send(alice, { type: 'execute', requestId: 'a' }), send(bob, { type: 'execute', requestId: 'b' })]);
    const results = [alice.last('result'), bob.last('result')];
    assert.deepEqual(results.map((r) => r.ok).sort(), [false, true]);
    assert.equal(alice.last('state').game.currentRound, 1);
  });

  it('打完一場：結束時寫入勝者並推給雙方', async () => {
    const { alice, bob, send, records } = await startedRoom();
    const round = async (a, b) => {
      await send(alice, { type: 'submit', cardIds: a });
      await send(bob, { type: 'submit', cardIds: b });
      await send(alice, { type: 'execute', requestId: 'x' });
    };
    await round(['move_forward_1'], ['move_forward_1']);
    await round(['move_forward_1', 'attack_bash'], ['attack_fireball']);
    for (let i = 0; i < 3; i++) await round(['attack_bash'], ['attack_fireball']);
    assert.deepEqual(alice.last('result').result, { round: 5, isGameOver: true, winner: 'alice' });
    assert.equal(bob.last('state').game.status, 'finished');
    assert.equal(bob.last('state').game.winner, 'alice');
    assert.deepEqual(records.at(-1).winner, 'alice');
  });

  it('不認得的指令回 400', async () => {
    const { alice, send } = await startedRoom();
    await send(alice, { type: 'cheat', requestId: 'z' });
    assert.deepEqual(alice.last('result'), { type: 'result', requestId: 'z', ok: false, status: 400, message: '不認得的指令' });
  });
});
