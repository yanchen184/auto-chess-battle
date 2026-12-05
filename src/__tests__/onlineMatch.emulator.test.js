/** @jest-environment node */
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  query,
  updateDoc,
  where
} from 'firebase/firestore';
import { get, goOffline, goOnline, ref, update } from 'firebase/database';
import { createGame, executeRound, joinGame, selectCards } from '../services/gameService';
import { db, disconnect, emulatorsRunning, realtimeDb } from '../testSupport/emulatorFirebase';

jest.mock('../firebase/config', () => require('../testSupport/emulatorFirebase'));

const describeOnline = emulatorsRunning ? describe : describe.skip;
const OPPONENT = { playerId: 'bob', playerName: '乙', playerCharacter: 'mage' };

const newGame = () =>
  createGame({ creatorId: 'alice', creatorName: '甲', creatorCharacter: 'warrior' });
const readRealtime = async (id) => (await get(ref(realtimeDb, `games/${id}`))).val();
const readDoc = async (id) => (await getDoc(doc(db, 'games', id))).data();
const countWhere = async (name, id) =>
  (await getDocs(query(collection(db, name), where('gameId', '==', id)))).size;

const startedGame = async () => {
  const game = await newGame();
  await joinGame(game.id, OPPONENT);
  return game;
};

const playRound = async (id, aliceCards, bobCards) => {
  await selectCards(id, 'alice', aliceCards);
  await selectCards(id, 'bob', bobCards);
  await executeRound(id);
  return readRealtime(id);
};

describeOnline('連線對局（本機 Firebase 模擬器，套用 repo 的規則檔）', () => {
  beforeEach(() => {
    jest.spyOn(console, 'error').mockImplementation(() => {});
    jest.spyOn(console, 'warn').mockImplementation(() => {});
    jest.spyOn(console, 'log').mockImplementation(() => {});
  });
  afterAll(() => disconnect());

  test('ONLINE-01 建立對局：兩個資料庫都有紀錄，建立者在 (0,2)', async () => {
    const game = await newGame();
    expect(await readDoc(game.id)).toMatchObject({ status: 'waiting', creatorId: 'alice' });
    const live = await readRealtime(game.id);
    expect(live).toMatchObject({ status: 'waiting', currentRound: 0 });
    expect(live.players.alice).toMatchObject({ seat: 1, position: { x: 0, y: 2 }, health: 120 });
  });

  test('ONLINE-02 不存在的對局與自己的對局不能加入', async () => {
    await expect(joinGame('missing', OPPONENT)).rejects.toThrow('遊戲不存在');
    const game = await newGame();
    await expect(joinGame(game.id, { ...OPPONENT, playerId: 'alice' })).rejects.toThrow(
      '你已經加入了這個遊戲'
    );
  });

  test('ONLINE-04 第二位玩家加入：兩個資料庫都變成 ready，加入者在 (4,2)', async () => {
    const game = await startedGame();
    expect(await readDoc(game.id)).toMatchObject({ status: 'ready', opponentId: 'bob' });
    const live = await readRealtime(game.id);
    expect(live.status).toBe('ready');
    expect(live.players.bob).toMatchObject({ seat: 2, position: { x: 4, y: 2 }, mana: 120 });
  });

  test('ONLINE-05 第三人不能加入；同一位加入者重新加入不改變狀態', async () => {
    const game = await startedGame();
    await expect(
      joinGame(game.id, { ...OPPONENT, playerId: 'carol' })
    ).rejects.toThrow('遊戲已開始或已結束');
    await playRound(game.id, ['move_right_1'], ['move_right_1']);
    const before = await readRealtime(game.id);
    await expect(joinGame(game.id, OPPONENT)).resolves.toMatchObject({ id: game.id, opponentId: 'bob' });
    expect(await readRealtime(game.id)).toEqual(before);
  });

  test('ONLINE-06 確認選牌寫入玩家自己的欄位', async () => {
    const game = await startedGame();
    await selectCards(game.id, 'alice', ['move_right_1']);
    const live = await readRealtime(game.id);
    expect(live.players.alice).toMatchObject({ selectedCards: ['move_right_1'], isReady: true });
    expect(live.players.bob.isReady).toBe(false);
  });

  test('ONLINE-07 一般回合結算：狀態回到 ready，回合紀錄寫入', async () => {
    const game = await startedGame();
    const live = await playRound(game.id, ['move_right_1'], ['move_right_1']);
    expect(live).toMatchObject({ status: 'ready', currentRound: 1 });
    expect(live.players.alice).toMatchObject({ position: { x: 1, y: 2 }, isReady: false });
    expect(live.players.bob.position).toEqual({ x: 3, y: 2 });
    expect(await countWhere('game_moves', game.id)).toBe(1);
  });

  test('ONLINE-08 雙方同時執行回合只結算一次', async () => {
    const game = await startedGame();
    await selectCards(game.id, 'alice', ['move_right_1']);
    const results = await Promise.allSettled([executeRound(game.id), executeRound(game.id)]);
    expect(results.map((r) => r.status).sort()).toEqual(['fulfilled', 'rejected']);
    const live = await readRealtime(game.id);
    expect(live).toMatchObject({ status: 'ready', currentRound: 1 });
    expect(live.players.alice.position).toEqual({ x: 1, y: 2 });
    expect(await countWhere('game_moves', game.id)).toBe(1);
  });

  test('ONLINE-09 結算途中失敗，狀態回到 ready，可以再執行', async () => {
    const game = await newGame();
    await update(ref(realtimeDb, `games/${game.id}`), { status: 'ready' });
    await expect(executeRound(game.id)).rejects.toThrow('需要兩名玩家');
    expect((await readRealtime(game.id)).status).toBe('ready');
  });

  test('ONLINE-10 從加入一路打到終局，兩個資料庫的結果一致', async () => {
    const game = await startedGame();
    await playRound(game.id, ['move_right_1'], ['move_right_1', 'move_forward_1']);
    let live = await playRound(game.id, ['move_right_1'], ['move_right_1']);
    expect(live.players.alice.position).toEqual({ x: 2, y: 2 });
    expect(live.players.bob.position).toEqual({ x: 2, y: 1 });

    live = await playRound(game.id, ['attack_bash'], ['attack_fireball']);
    expect(live.players.bob).toMatchObject({ health: 40, mana: 65 });
    expect(live.players.alice).toMatchObject({ health: 85, mana: 40 });

    live = await playRound(game.id, ['attack_bash'], ['attack_fireball']);
    expect(live).toMatchObject({ status: 'finished', winner: 'alice', currentRound: 4 });
    expect(live.players.bob.health).toBe(0);
    expect(await readDoc(game.id)).toMatchObject({ status: 'finished', winner: 'alice' });
    expect(await countWhere('game_history', game.id)).toBe(1);
    expect(await countWhere('game_moves', game.id)).toBe(4);
    await expect(executeRound(game.id)).rejects.toThrow('遊戲不存在、回合已在執行或遊戲已結束');
  });

  test('ONLINE-11 斷線期間對手的變更，重新連線後讀得到', async () => {
    const game = await startedGame();
    goOffline(realtimeDb);
    goOnline(realtimeDb);
    await selectCards(game.id, 'bob', ['move_right_1']);
    goOffline(realtimeDb);
    goOnline(realtimeDb);
    const live = await readRealtime(game.id);
    expect(live.players.bob).toMatchObject({ isReady: true, selectedCards: ['move_right_1'] });
  });

  test('ONLINE-G6 缺口：任何人都能改寫別人的對局狀態', async () => {
    const game = await newGame();
    await update(ref(realtimeDb, `games/${game.id}/players/alice`), { health: 1 });
    expect((await readRealtime(game.id)).players.alice.health).toBe(1);
  });

  test('ONLINE-03 規則檔：對局文件不能刪除；紀錄只能新增，不能修改或刪除', async () => {
    const game = await newGame();
    const denied = { code: 'permission-denied' };
    await expect(deleteDoc(doc(db, 'games', game.id))).rejects.toMatchObject(denied);
    for (const name of ['game_moves', 'game_history']) {
      await expect(addDoc(collection(db, name), {})).rejects.toMatchObject(denied);
      const record = await addDoc(collection(db, name), { gameId: game.id });
      await expect(updateDoc(record, { gameId: 'other' })).rejects.toMatchObject(denied);
      await expect(deleteDoc(record)).rejects.toMatchObject(denied);
    }
  });
});
