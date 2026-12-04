/** @jest-environment node */
import { addDoc, collection, doc, getDoc, deleteDoc } from 'firebase/firestore';
import { get, ref, set, update } from 'firebase/database';
import { createGame, executeRound, joinGame, selectCards } from '../services/gameService';
import { db, disconnect, emulatorsRunning, realtimeDb } from '../testSupport/emulatorFirebase';
import { boardWith, player } from '../testSupport/gameFixtures';

jest.mock('../firebase/config', () => require('../testSupport/emulatorFirebase'));

const describeOnline = emulatorsRunning ? describe : describe.skip;
const OPPONENT = { playerId: 'bob', playerName: '乙', playerCharacter: 'mage' };

const newGame = () =>
  createGame({ creatorId: 'alice', creatorName: '甲', creatorCharacter: 'warrior' });
const readRealtime = async (id) => (await get(ref(realtimeDb, `games/${id}`))).val();
const readDoc = async (id) => (await getDoc(doc(db, 'games', id))).data();

// 補上目前 joinGame 寫不進去的第二位玩家。
const seatOpponent = (id, overrides = {}) =>
  update(ref(realtimeDb, `games/${id}`), {
    status: 'ready',
    'players/bob': player('bob', 'mage', { position: { x: 4, y: 2 }, ...overrides })
  });

// 每格多一個欄位，讓空格不會被 Realtime Database 移除。
const storeFullBoard = (id) =>
  set(
    ref(realtimeDb, `games/${id}/boardState`),
    boardWith({}).map((row) => row.map(() => ({ kept: true })))
  );

describeOnline('連線對局（本機 Firebase 模擬器，套用 repo 的規則檔）', () => {
  beforeEach(() => {
    jest.spyOn(console, 'error').mockImplementation(() => {});
    jest.spyOn(console, 'warn').mockImplementation(() => {});
  });
  afterAll(() => disconnect());

  test('ONLINE-01 建立對局：兩個資料庫都有紀錄，建立者在 (0,2)', async () => {
    const game = await newGame();
    expect(await readDoc(game.id)).toMatchObject({ status: 'waiting', creatorId: 'alice' });
    const live = await readRealtime(game.id);
    expect(live).toMatchObject({ status: 'waiting', currentRound: 0 });
    expect(live.players.alice).toMatchObject({ position: { x: 0, y: 2 }, health: 120, mana: 80 });
  });

  test('ONLINE-02 不存在的對局與自己的對局不能加入', async () => {
    await expect(joinGame('missing', OPPONENT)).rejects.toThrow('遊戲不存在');
    const game = await newGame();
    await expect(joinGame(game.id, { ...OPPONENT, playerId: 'alice' })).rejects.toThrow(
      '你已經加入了這個遊戲'
    );
  });

  test('ONLINE-G1 缺口：加入對局失敗，對局卡在 ready 而且不能再加入', async () => {
    const game = await newGame();
    await expect(joinGame(game.id, OPPONENT)).rejects.toThrow(/invalid key/);
    expect(await readDoc(game.id)).toMatchObject({ status: 'ready', opponentId: 'bob' });
    const live = await readRealtime(game.id);
    expect(live.status).toBe('waiting');
    expect(Object.keys(live.players)).toEqual(['alice']);
    await expect(joinGame(game.id, OPPONENT)).rejects.toThrow('遊戲已開始或已結束');
  });

  test('ONLINE-G2 缺口：確認選牌失敗', async () => {
    const game = await newGame();
    await seatOpponent(game.id);
    await expect(selectCards(game.id, 'alice', ['move_right_1'])).rejects.toThrow(/invalid key/);
    expect((await readRealtime(game.id)).players.alice).toMatchObject({ isReady: false });
  });

  test('ONLINE-G3 缺口：空棋盤沒有存進資料庫，執行回合後卡在 executing', async () => {
    const game = await newGame();
    await seatOpponent(game.id);
    expect((await readRealtime(game.id)).boardState).toBeUndefined();
    await expect(executeRound(game.id)).rejects.toThrow(/JSON/);
    expect((await readRealtime(game.id)).status).toBe('executing');

    const positions = { alice: { x: 0, y: 2 }, bob: { x: 4, y: 2 } };
    await set(ref(realtimeDb, `games/${game.id}/boardState`), boardWith(positions));
    await expect(executeRound(game.id)).rejects.toThrow(TypeError);
  });

  test('ONLINE-G4 缺口：一般回合已結算，但回合紀錄被規則拒絕', async () => {
    const game = await newGame();
    await seatOpponent(game.id);
    await storeFullBoard(game.id);
    await expect(executeRound(game.id)).rejects.toMatchObject({ code: 'permission-denied' });
    expect(await readRealtime(game.id)).toMatchObject({ status: 'ready', currentRound: 1 });
  });

  test('ONLINE-G5 缺口：終局時對局文件已結束，即時狀態卡在 executing', async () => {
    const game = await newGame();
    await seatOpponent(game.id, { health: 0 });
    await storeFullBoard(game.id);
    await expect(executeRound(game.id)).rejects.toMatchObject({ code: 'permission-denied' });
    expect(await readDoc(game.id)).toMatchObject({ status: 'finished', winner: 'alice' });
    expect((await readRealtime(game.id)).status).toBe('executing');
  });

  test('ONLINE-G6 缺口：任何人都能改寫別人的對局狀態', async () => {
    const game = await newGame();
    await update(ref(realtimeDb, `games/${game.id}/players/alice`), { health: 1 });
    expect((await readRealtime(game.id)).players.alice.health).toBe(1);
  });

  test('ONLINE-03 規則檔：對局文件不能刪除，game_moves 與 game_history 不能寫入', async () => {
    const game = await newGame();
    const denied = { code: 'permission-denied' };
    await expect(deleteDoc(doc(db, 'games', game.id))).rejects.toMatchObject(denied);
    await expect(addDoc(collection(db, 'game_moves'), {})).rejects.toMatchObject(denied);
    await expect(addDoc(collection(db, 'game_history'), {})).rejects.toMatchObject(denied);
  });
});
