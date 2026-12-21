import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  GameError,
  createGame,
  executeRound,
  joinGame,
  newGameId,
  requireCharacter,
  requireGameId,
  submitCards,
  summarize,
} from '../src/game.js';

const alice = { id: 'alice', name: 'Alice' };
const bob = { id: 'bob', name: 'Bob' };
const carol = { id: 'carol', name: 'Carol' };

const fails = (fn, status, message) =>
  assert.throws(fn, (error) => error instanceof GameError && error.status === status && error.message === message);

const startedGame = () => joinGame(createGame('g1', alice, 'warrior', 1), bob, 'mage', 2).game;

/** 雙方各出一手後結算，回傳結算結果。 */
function playRound(game, aliceCards, bobCards) {
  let secrets = {};
  ({ game, secrets } = submitCards(game, secrets, 'alice', aliceCards));
  ({ game, secrets } = submitCards(game, secrets, 'bob', bobCards));
  return executeRound(game, secrets, 'alice');
}

describe('建立與加入', () => {
  it('建立者坐座位 1、加入者坐座位 2，起始位置與角色數值正確', () => {
    const game = startedGame();
    assert.equal(game.status, 'ready');
    assert.equal(game.opponentId, 'bob');
    assert.deepEqual([game.players.alice.seat, game.players.alice.position, game.players.alice.health], [1, { x: 0, y: 2 }, 190]);
    assert.deepEqual([game.players.bob.seat, game.players.bob.position, game.players.bob.mana], [2, { x: 4, y: 2 }, 120]);
  });

  it('不存在的遊戲、加入自己的遊戲、第三人加入都拒絕', () => {
    fails(() => joinGame(null, bob, 'mage'), 404, '遊戲不存在');
    fails(() => joinGame(createGame('g1', alice, 'warrior'), alice, 'mage'), 409, '你已經加入了這個遊戲');
    fails(() => joinGame(startedGame(), carol, 'rogue'), 409, '遊戲已開始或已結束');
  });

  it('同一位對手再加入不改變對局', () => {
    const game = startedGame();
    const again = joinGame(game, bob, 'rogue', 99);
    assert.equal(again.rejoined, true);
    assert.equal(again.game, game);
  });

  it('角色與遊戲 ID 格式不符都拒絕', () => {
    fails(() => requireCharacter('dragon'), 400, '角色不存在');
    fails(() => requireCharacter(undefined), 400, '角色不存在');
    fails(() => requireGameId('../x'), 400, '遊戲 ID 格式錯誤');
    fails(() => requireGameId('a'.repeat(65)), 400, '遊戲 ID 格式錯誤');
    assert.match(newGameId(), /^[A-Za-z0-9]{10}$/);
  });
});

describe('選牌', () => {
  it('對手只看到 isReady，出牌存在 secrets；同回合不能重選', () => {
    const { game, secrets } = submitCards(startedGame(), {}, 'alice', ['move_forward_1']);
    assert.equal(game.players.alice.isReady, true);
    assert.equal(game.players.alice.selectedCards, undefined);
    assert.deepEqual(secrets.alice, { round: 0, cards: ['move_forward_1'] });
    fails(() => submitCards(game, secrets, 'alice', ['move_forward_1']), 409, '本回合已確認選牌');
  });

  it('非成員、等待中、法力不足、別的角色的牌、超過三張都拒絕', () => {
    fails(() => submitCards(startedGame(), {}, 'carol', ['move_forward_1']), 404, '遊戲不存在');
    fails(() => submitCards(createGame('g1', alice, 'warrior'), {}, 'alice', ['move_forward_1']), 409, '目前不能選牌');
    assert.throws(() => submitCards(startedGame(), {}, 'bob', ['attack_bash']), (e) => e.status === 400);
    assert.throws(() => submitCards(startedGame(), {}, 'alice', ['move_forward_1', 'move_forward_1', 'move_forward_1', 'move_forward_1']), (e) => e.status === 400);
    assert.throws(() => submitCards(startedGame(), {}, 'bob', ['attack_meteor', 'attack_meteor', 'attack_meteor']), (e) => e.status === 400);
  });
});

describe('結算', () => {
  it('人數不足、只有一方確認都不能執行', () => {
    fails(() => executeRound(createGame('g1', alice, 'warrior'), {}, 'alice'), 409, '需要兩名玩家');
    const { game, secrets } = submitCards(startedGame(), {}, 'alice', ['move_forward_1']);
    fails(() => executeRound(game, secrets, 'alice'), 409, '雙方都確認選牌後才能執行回合');
  });

  it('一回合雙方前進一格', () => {
    const outcome = playRound(startedGame(), ['move_forward_1'], ['move_forward_1']);
    assert.equal(outcome.state.status, 'ready');
    assert.equal(outcome.state.currentRound, 1);
    assert.deepEqual(outcome.state.players.alice.position, { x: 1, y: 2 });
    assert.deepEqual(outcome.state.players.bob.position, { x: 3, y: 2 });
    assert.equal(outcome.state.players.alice.isReady, false);
  });

  it('打完一場：第五回合 alice 獲勝，之後不能再選牌或執行', () => {
    let game = playRound(startedGame(), ['move_forward_1'], ['move_forward_1']).state;
    game = playRound(game, ['move_forward_1', 'attack_bash'], ['attack_fireball']).state;
    assert.deepEqual(game.players.alice.position, { x: 2, y: 2 });
    assert.deepEqual([game.players.alice.health, game.players.alice.mana], [155, 80]);
    assert.deepEqual([game.players.bob.health, game.players.bob.mana], [110, 120]);
    game = playRound(game, ['attack_bash'], ['attack_fireball']).state;
    game = playRound(game, ['attack_bash'], ['attack_fireball']).state;
    assert.deepEqual([game.players.alice.health, game.players.bob.health], [85, 30]);

    const final = playRound(game, ['attack_bash'], ['attack_fireball']);
    assert.equal(final.isGameOver, true);
    assert.equal(final.state.status, 'finished');
    assert.equal(final.state.winner, 'alice');
    assert.equal(final.state.currentRound, 5);
    assert.deepEqual([final.state.players.alice.health, final.state.players.bob.health], [50, 0]);
    fails(() => submitCards(final.state, {}, 'alice', ['attack_bash']), 409, '目前不能選牌');
    fails(() => executeRound(final.state, {}, 'alice'), 409, '回合已在執行或遊戲已結束');
    assert.equal(summarize(final.state).winner, 'alice');
  });

  /** 打完三回合：alice 40 生命、bob 70 生命，雙方都在彼此攻擊範圍內 */
  const nearDeath = () => {
    let game = playRound(startedGame(), ['move_forward_1'], ['move_forward_1']).state;
    game = playRound(game, ['move_forward_1', 'attack_bash'], ['attack_meteor', 'attack_fireball']).state;
    game = playRound(game, ['attack_bash'], ['attack_meteor', 'attack_fireball']).state;
    assert.deepEqual([game.players.alice.health, game.players.bob.health], [40, 70]);
    return game;
  };

  it('雙方同時歸零時，該回合造成傷害較多的一方獲勝', () => {
    const final = playRound(nearDeath(), ['attack_bash', 'attack_straight_line', 'attack_sweep'], ['attack_fireball', 'attack_lightning']);
    assert.deepEqual([final.state.players.alice.health, final.state.players.bob.health], [0, 0]);
    assert.equal(final.state.status, 'finished');
    assert.equal(final.winner, 'alice');
    assert.equal(summarize(final.state).winner, 'alice');
  });

  /** 把雙方生命改成指定值，讓同傷害平手不受角色血量影響 */
  const withHealth = (game, alice, bob) => ({
    ...game,
    players: {
      ...game.players,
      alice: { ...game.players.alice, health: alice },
      bob: { ...game.players.bob, health: bob }
    }
  });

  it('雙方同時歸零且造成傷害相同為平手', () => {
    const final = playRound(withHealth(nearDeath(), 20, 50), ['attack_bash', 'attack_sweep'], ['attack_fireball', 'attack_lightning']);
    assert.deepEqual([final.state.players.alice.health, final.state.players.bob.health], [0, 0]);
    assert.equal(final.state.status, 'finished');
    assert.equal(final.winner, null);
    assert.equal(summarize(final.state).winner, null);
  });
});
