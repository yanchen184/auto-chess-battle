/** @jest-environment node */
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where
} from 'firebase/firestore';
import { get, goOffline, goOnline, ref, set, update } from 'firebase/database';
import { createGame, exchangeLobbyTicket, executeRound, joinGame, selectCards } from '../services/gameService';
import {
  db,
  disconnect,
  emulatorsRunning,
  realtimeDb,
  signInAs,
  signInAsLobbyPlayer,
  signOut,
  writeRealtimeAsOwner
} from '../testSupport/emulatorFirebase';
import { player } from '../testSupport/gameFixtures';

jest.mock('../firebase/config', () => require('../testSupport/emulatorFirebase'));
// 每個測試要經過多次 functions 呼叫；第一次呼叫含冷啟動
jest.setTimeout(20000);

const describeOnline = emulatorsRunning ? describe : describe.skip;
const RTDB_DENIED = /permission.denied/i;
const FIRESTORE_DENIED = { code: 'permission-denied' };
const ROUND_CLOSED = '遊戲不存在、回合已在執行或遊戲已結束';
const ids = {};

const as = (name) => signInAs(name);
const opponent = (name = 'bob') => ({ playerName: name, playerCharacter: 'mage' });

const newGame = async () => {
  await as('alice');
  return createGame({ creatorName: '甲', creatorCharacter: 'warrior' });
};
const readRealtime = async (id) => (await get(ref(realtimeDb, `games/${id}`))).val();
const readSecret = async (id, uid) => (await get(ref(realtimeDb, `gameSecrets/${id}/${uid}`))).val();
const readDoc = async (id) => (await getDoc(doc(db, 'games', id))).data();
const countWhere = async (name, id) =>
  (await getDocs(query(collection(db, name), where('gameId', '==', id)))).size;

const startedGame = async () => {
  const game = await newGame();
  await as('bob');
  await joinGame(game.id, opponent());
  await as('alice');
  return game;
};

const playRound = async (id, aliceCards, bobCards) => {
  await as('bob');
  await selectCards(id, bobCards);
  await as('alice');
  await selectCards(id, aliceCards);
  await executeRound(id);
  return readRealtime(id);
};

describeOnline('連線對局（本機 Firebase 模擬器，套用 repo 的規則檔與 functions/）', () => {
  beforeAll(async () => {
    for (const name of ['alice', 'bob', 'carol']) {
      ids[name] = await signInAs(name);
    }
  });
  beforeEach(() => {
    jest.spyOn(console, 'error').mockImplementation(() => {});
    jest.spyOn(console, 'warn').mockImplementation(() => {});
    jest.spyOn(console, 'log').mockImplementation(() => {});
  });
  afterAll(() => disconnect());

  test('ONLINE-01 建立對局：兩個資料庫都有紀錄，建立者在 (0,2)', async () => {
    const game = await newGame();
    expect(await readDoc(game.id)).toMatchObject({ status: 'waiting', creatorId: ids.alice });
    const live = await readRealtime(game.id);
    expect(live).toMatchObject({ status: 'waiting', currentRound: 0 });
    expect(live.players[ids.alice]).toMatchObject({ seat: 1, position: { x: 0, y: 2 }, health: 120 });
  });

  test('ONLINE-02 不存在的對局與自己的對局不能加入', async () => {
    await as('bob');
    await expect(joinGame('missing', opponent())).rejects.toThrow('遊戲不存在');
    const game = await newGame();
    await expect(joinGame(game.id, opponent('alice'))).rejects.toThrow('你已經加入了這個遊戲');
  });

  test('ONLINE-04 第二位玩家加入：兩個資料庫都變成 ready，加入者在 (4,2)', async () => {
    const game = await startedGame();
    expect(await readDoc(game.id)).toMatchObject({ status: 'ready', opponentId: ids.bob });
    const live = await readRealtime(game.id);
    expect(live.status).toBe('ready');
    expect(live.players[ids.bob]).toMatchObject({ seat: 2, position: { x: 4, y: 2 }, mana: 120 });
  });

  test('ONLINE-05 第三人不能加入；同一位加入者重新加入不改變狀態', async () => {
    const game = await startedGame();
    await as('carol');
    await expect(joinGame(game.id, opponent('carol'))).rejects.toThrow('遊戲已開始或已結束');
    await playRound(game.id, ['move_right_1'], ['move_right_1']);
    const before = await readRealtime(game.id);
    await as('bob');
    await expect(joinGame(game.id, opponent())).resolves.toMatchObject({ id: game.id, opponentId: ids.bob });
    expect(await readRealtime(game.id)).toEqual(before);
  });

  test('ONLINE-06 確認選牌：出牌存進本人的私人節點，對局節點只顯示已準備', async () => {
    const game = await startedGame();
    await selectCards(game.id, ['move_right_1']);
    expect(await readSecret(game.id, ids.alice)).toEqual({ round: 0, cards: ['move_right_1'] });
    const live = await readRealtime(game.id);
    expect(live.players[ids.alice].isReady).toBe(true);
    expect(live.players[ids.alice]).not.toHaveProperty('selectedCards');
    expect(live.players[ids.bob].isReady).toBe(false);
  });

  test('ONLINE-07 一般回合結算：狀態回到 ready，回合紀錄寫入，私人出牌刪除', async () => {
    const game = await startedGame();
    const live = await playRound(game.id, ['move_forward_1'], ['move_forward_1']);
    expect(live).toMatchObject({ status: 'ready', currentRound: 1 });
    expect(live.players[ids.alice]).toMatchObject({ position: { x: 1, y: 2 }, isReady: false });
    expect(live.players[ids.bob].position).toEqual({ x: 3, y: 2 });
    expect(await readSecret(game.id, ids.alice)).toBeNull();
    expect(await countWhere('game_moves', game.id)).toBe(1);
  });

  test('ONLINE-08 雙方同時執行回合只結算一次', async () => {
    const game = await startedGame();
    await as('bob');
    await selectCards(game.id, ['move_forward_1']);
    await as('alice');
    await selectCards(game.id, ['move_forward_1']);
    const results = await Promise.allSettled([executeRound(game.id), executeRound(game.id)]);
    expect(results.map((r) => r.status).sort()).toEqual(['fulfilled', 'rejected']);
    const live = await readRealtime(game.id);
    expect(live).toMatchObject({ status: 'ready', currentRound: 1 });
    expect(live.players[ids.alice].position).toEqual({ x: 1, y: 2 });
    expect(await countWhere('game_moves', game.id)).toBe(1);
  });

  test('ONLINE-09 結算條件不成立時不寫入任何資料', async () => {
    await writeRealtimeAsOwner('games/broken-round', {
      status: 'ready',
      currentRound: 0,
      players: { [ids.alice]: { ...player(ids.alice, 'warrior'), seat: 1 } }
    });
    await as('alice');
    await expect(executeRound('broken-round')).rejects.toThrow('需要兩名玩家');
    expect(await readRealtime('broken-round')).toMatchObject({ status: 'ready', currentRound: 0 });
    expect(await countWhere('game_moves', 'broken-round')).toBe(0);
  });

  // 只經由 functions 建立、加入、出牌與結算，不以管理員身分寫入對局
  test('ONLINE-10 從開局自然打到終局，兩個資料庫的結果一致', async () => {
    const game = await startedGame();
    let live = await playRound(game.id, ['move_forward_1'], ['move_forward_1']);
    expect(live.players[ids.alice]).toMatchObject({ position: { x: 1, y: 2 }, mana: 80 });
    expect(live.players[ids.bob]).toMatchObject({ position: { x: 3, y: 2 }, mana: 120 });

    // 甲前進到 (2,2) 後重擊前方 (3,2)；乙火球打前方 (2,2)
    live = await playRound(game.id, ['move_forward_1', 'attack_bash'], ['attack_fireball']);
    expect(live.players[ids.alice]).toMatchObject({ position: { x: 2, y: 2 }, health: 85, mana: 80 });
    expect(live.players[ids.bob]).toMatchObject({ health: 40, mana: 120 });

    live = await playRound(game.id, ['attack_bash'], ['attack_fireball']);
    expect(live).toMatchObject({ status: 'finished', winner: ids.alice, currentRound: 3 });
    expect(live.players[ids.bob].health).toBe(0);
    expect(live.players[ids.alice].health).toBe(50);
    expect(await readDoc(game.id)).toMatchObject({ status: 'finished', winner: ids.alice });
    expect(await countWhere('game_history', game.id)).toBe(1);
    expect(await countWhere('game_moves', game.id)).toBe(3);
    await expect(selectCards(game.id, ['move_left_1'])).rejects.toThrow('目前不能選牌');
    await expect(executeRound(game.id)).rejects.toThrow(ROUND_CLOSED);
    await expect(set(ref(realtimeDb, `games/${game.id}/status`), 'ready')).rejects.toThrow(RTDB_DENIED);
  });

  test('ONLINE-21 自然打到雙方同時歸零：兩個資料庫都記為平手（原 RULE-G5）', async () => {
    const game = await startedGame();
    await playRound(game.id, ['move_forward_1'], ['move_forward_1']);
    // 甲走到 (2,2)；乙用隕石、火球、閃電鏈打前方 (2,2)，共 110
    let live = await playRound(game.id, ['move_forward_1'], ['attack_meteor', 'attack_fireball', 'attack_lightning']);
    expect(live.players[ids.alice]).toMatchObject({ position: { x: 2, y: 2 }, health: 10, mana: 80 });
    expect(live.players[ids.bob]).toMatchObject({ health: 80, mana: 70 });

    // 甲猛擊、直線斬擊、橫掃共 95；乙火球、閃電鏈共 65
    live = await playRound(game.id, ['attack_bash', 'attack_straight_line', 'attack_sweep'], ['attack_fireball', 'attack_lightning']);
    expect(live).toMatchObject({ status: 'finished', currentRound: 3 });
    expect(live.winner ?? null).toBeNull();
    expect(live.players[ids.alice].health).toBe(0);
    expect(live.players[ids.bob].health).toBe(0);
    expect(await readDoc(game.id)).toMatchObject({ status: 'finished', winner: null });
    const history = await getDocs(query(collection(db, 'game_history'), where('gameId', '==', game.id)));
    expect(history.docs.map((d) => d.data().winner)).toEqual([null]);
    await expect(executeRound(game.id)).rejects.toThrow(ROUND_CLOSED);
  });

  test('ONLINE-11 斷線重連：讀得到對手已準備，讀不到對手出牌；自己的出牌還在', async () => {
    const game = await startedGame();
    await as('bob');
    goOffline(realtimeDb);
    goOnline(realtimeDb);
    await selectCards(game.id, ['move_right_1']);
    goOffline(realtimeDb);
    goOnline(realtimeDb);
    expect(await readSecret(game.id, ids.bob)).toEqual({ round: 0, cards: ['move_right_1'] });
    await expect(selectCards(game.id, ['move_left_1'])).rejects.toThrow('本回合已確認選牌');

    await as('alice');
    goOffline(realtimeDb);
    goOnline(realtimeDb);
    const live = await readRealtime(game.id);
    expect(live.players[ids.bob].isReady).toBe(true);
    expect(live.players[ids.bob]).not.toHaveProperty('selectedCards');
    await expect(readSecret(game.id, ids.bob)).rejects.toThrow(RTDB_DENIED);
  });

  test('ONLINE-20 對局中途斷線重連：位置、生命、魔力、回合與自己的出牌都保留，並能接著打完', async () => {
    const game = await startedGame();
    await playRound(game.id, ['move_forward_1'], ['move_forward_1']);
    await playRound(game.id, ['move_forward_1', 'attack_bash'], ['attack_fireball']);

    await as('bob');
    await selectCards(game.id, ['attack_fireball']);
    goOffline(realtimeDb);
    goOnline(realtimeDb);
    expect(await readSecret(game.id, ids.bob)).toEqual({ round: 2, cards: ['attack_fireball'] });

    await as('alice');
    goOffline(realtimeDb);
    goOnline(realtimeDb);
    const resumed = await readRealtime(game.id);
    expect(resumed).toMatchObject({ status: 'ready', currentRound: 2 });
    expect(resumed.players[ids.alice]).toMatchObject({ position: { x: 2, y: 2 }, health: 85, mana: 80, isReady: false });
    expect(resumed.players[ids.bob]).toMatchObject({ position: { x: 3, y: 2 }, health: 40, mana: 120, isReady: true });

    await selectCards(game.id, ['attack_bash']);
    await executeRound(game.id);
    expect(await readRealtime(game.id)).toMatchObject({ status: 'finished', winner: ids.alice });
  });

  test('ONLINE-12 未登入：不能讀寫對局，也不能呼叫伺服器或新增紀錄', async () => {
    const game = await startedGame();
    await signOut();
    await expect(get(ref(realtimeDb, `games/${game.id}`))).rejects.toThrow(RTDB_DENIED);
    await expect(
      update(ref(realtimeDb, `games/${game.id}/players/${ids.alice}`), { health: 1 })
    ).rejects.toThrow(RTDB_DENIED);
    await expect(set(ref(realtimeDb, 'games/anonymous'), { status: 'waiting' })).rejects.toThrow(RTDB_DENIED);
    await expect(getDoc(doc(db, 'games', game.id))).rejects.toMatchObject(FIRESTORE_DENIED);
    await expect(
      addDoc(collection(db, 'games'), { creatorId: 'nobody', status: 'waiting' })
    ).rejects.toMatchObject(FIRESTORE_DENIED);
    await expect(addDoc(collection(db, 'game_moves'), { gameId: game.id })).rejects.toMatchObject(FIRESTORE_DENIED);
    await expect(createGame({ creatorName: '無', creatorCharacter: 'warrior' })).rejects.toThrow('請先登入');
    await expect(executeRound(game.id)).rejects.toThrow('請先登入');
  });

  test('ONLINE-13 非成員：讀不到對局與出牌，不能改寫，也不能代為出牌或結算', async () => {
    const game = await startedGame();
    await as('bob');
    await selectCards(game.id, ['move_right_1']);
    await as('carol');
    const live = `games/${game.id}`;
    await expect(get(ref(realtimeDb, live))).rejects.toThrow(RTDB_DENIED);
    await expect(get(ref(realtimeDb, `gameSecrets/${game.id}`))).rejects.toThrow(RTDB_DENIED);
    await expect(readSecret(game.id, ids.bob)).rejects.toThrow(RTDB_DENIED);
    await expect(update(ref(realtimeDb, `${live}/players/${ids.alice}`), { health: 1 })).rejects.toThrow(RTDB_DENIED);
    await expect(set(ref(realtimeDb, `${live}/status`), 'executing')).rejects.toThrow(RTDB_DENIED);
    await expect(set(ref(realtimeDb, live), null)).rejects.toThrow(RTDB_DENIED);
    await expect(set(ref(realtimeDb, `${live}/players/${ids.carol}`), player(ids.carol, 'rogue'))).rejects.toThrow(RTDB_DENIED);
    await expect(updateDoc(doc(db, 'games', game.id), { winner: ids.carol })).rejects.toMatchObject(FIRESTORE_DENIED);
    for (const name of ['game_moves', 'game_history']) {
      await expect(addDoc(collection(db, name), { gameId: game.id })).rejects.toMatchObject(FIRESTORE_DENIED);
    }
    await expect(selectCards(game.id, ['move_right_1'])).rejects.toThrow('遊戲不存在');
    await expect(executeRound(game.id)).rejects.toThrow('遊戲不存在');
  });

  test('ONLINE-14 成員不能直接改寫對局的任何欄位', async () => {
    const game = await startedGame();
    const live = `games/${game.id}`;
    const deniedWrites = [
      [`${live}/players/${ids.bob}`, { health: 1 }],
      [`${live}/players/${ids.bob}`, { isReady: true }],
      [`${live}/players/${ids.alice}`, { isReady: true }],
      [`${live}/players/${ids.alice}`, { health: 999, mana: 999 }],
      [`${live}/players/${ids.alice}`, { position: { x: 4, y: 4 } }],
      [live, { currentRound: 9, winner: ids.alice }],
      [live, { status: 'executing' }],
      [live, { boardState: [] }]
    ];
    for (const [path, value] of deniedWrites) {
      await expect(update(ref(realtimeDb, path), value)).rejects.toThrow(RTDB_DENIED);
    }
    const state = await readRealtime(game.id);
    expect(state).toMatchObject({ status: 'ready', currentRound: 0 });
    expect(state.players[ids.alice]).toMatchObject({ health: 120, mana: 80, position: { x: 0, y: 2 }, isReady: false });
    expect(state.players[ids.bob]).toMatchObject({ health: 80, isReady: false });
  });

  test('ONLINE-15 建立與加入不能冒用他人身分', async () => {
    await as('carol');
    await expect(
      addDoc(collection(db, 'games'), { creatorId: ids.alice, status: 'waiting', createdAt: serverTimestamp() })
    ).rejects.toMatchObject(FIRESTORE_DENIED);
    await expect(
      set(ref(realtimeDb, 'games/forged'), {
        status: 'waiting',
        players: { [ids.alice]: { ...player(ids.alice, 'warrior'), seat: 1 } }
      })
    ).rejects.toThrow(RTDB_DENIED);

    const game = await newGame();
    await as('carol');
    await expect(
      setDoc(doc(db, 'games', game.id), { creatorId: ids.carol, status: 'waiting' })
    ).rejects.toMatchObject(FIRESTORE_DENIED);
    await expect(
      updateDoc(doc(db, 'games', game.id), { opponentId: ids.bob, status: 'ready' })
    ).rejects.toMatchObject(FIRESTORE_DENIED);
    await expect(
      update(ref(realtimeDb, `games/${game.id}`), {
        status: 'ready',
        [`players/${ids.bob}`]: { ...player(ids.bob, 'mage'), seat: 2 }
      })
    ).rejects.toThrow(RTDB_DENIED);
    await as('alice');
    expect(await readDoc(game.id)).toMatchObject({ status: 'waiting' });
    expect(Object.keys((await readRealtime(game.id)).players)).toEqual([ids.alice]);
  });

  test('ONLINE-03 規則檔：對局文件與紀錄只能讀，成員也不能新增、修改或刪除', async () => {
    const started = await startedGame();
    await expect(deleteDoc(doc(db, 'games', started.id))).rejects.toMatchObject(FIRESTORE_DENIED);
    for (const name of ['game_moves', 'game_history']) {
      await expect(addDoc(collection(db, name), { gameId: started.id })).rejects.toMatchObject(FIRESTORE_DENIED);
    }
    await playRound(started.id, ['move_right_1'], ['move_right_1']);
    const [record] = (await getDocs(query(collection(db, 'game_moves'), where('gameId', '==', started.id)))).docs;
    await expect(updateDoc(record.ref, { gameId: 'other' })).rejects.toMatchObject(FIRESTORE_DENIED);
    await expect(deleteDoc(record.ref)).rejects.toMatchObject(FIRESTORE_DENIED);
  });

  test('ONLINE-16 伺服器檢查出牌：魔力不足、他角色卡、超過 3 張都拒絕，且不寫入', async () => {
    const game = await startedGame();
    await writeRealtimeAsOwner(`games/${game.id}/players/${ids.alice}/mana`, 10);
    await expect(selectCards(game.id, ['attack_straight_line'])).rejects.toThrow('魔力不足');
    await expect(selectCards(game.id, ['attack_backstab'])).rejects.toThrow('只能使用自己角色卡池中的卡');
    await expect(
      selectCards(game.id, ['move_forward_1', 'move_left_1', 'move_right_1', 'move_backward_1'])
    ).rejects.toThrow('每回合須選 1～3 張卡');
    expect(await readSecret(game.id, ids.alice)).toBeNull();
    expect((await readRealtime(game.id)).players[ids.alice].isReady).toBe(false);
  });

  test('ONLINE-17 只有一方確認時不能結算', async () => {
    const game = await startedGame();
    await selectCards(game.id, ['move_right_1']);
    await expect(executeRound(game.id)).rejects.toThrow('雙方都確認選牌後才能執行回合');
    expect(await readRealtime(game.id)).toMatchObject({ status: 'ready', currentRound: 0 });
    expect(await countWhere('game_moves', game.id)).toBe(0);
  });

  test('ONLINE-18 成員無法自行宣告執行權並改寫對手資料（原 ONLINE-G6）', async () => {
    const game = await startedGame();
    const live = `games/${game.id}`;
    await expect(update(ref(realtimeDb, live), { status: 'executing' })).rejects.toThrow(RTDB_DENIED);
    await expect(
      update(ref(realtimeDb, live), { status: 'ready', [`players/${ids.bob}/health`]: 1 })
    ).rejects.toThrow(RTDB_DENIED);
    await expect(
      set(ref(realtimeDb, `gameSecrets/${game.id}/${ids.alice}`), { round: 0, cards: ['attack_meteor'] })
    ).rejects.toThrow(RTDB_DENIED);
    expect((await readRealtime(game.id)).players[ids.bob].health).toBe(80);
  });

  test('ONLINE-19 選牌階段讀不到對手已確認的卡牌（原 ONLINE-G7）', async () => {
    const game = await startedGame();
    await as('bob');
    await selectCards(game.id, ['attack_fireball']);
    await as('alice');
    expect((await readRealtime(game.id)).players[ids.bob]).not.toHaveProperty('selectedCards');
    await expect(readSecret(game.id, ids.bob)).rejects.toThrow(RTDB_DENIED);
    await expect(get(ref(realtimeDb, `gameSecrets/${game.id}`))).rejects.toThrow(RTDB_DENIED);
  });

  test('ONLINE-22 大廳帳號建立與加入對局時，名稱以伺服器記下的大廳暱稱為準', async () => {
    const lobbyAlice = await signInAsLobbyPlayer('lobby-emu-alice', '大廳阿明');
    const game = await createGame({ creatorName: '冒充別人', creatorCharacter: 'warrior' });
    const lobbyBob = await signInAsLobbyPlayer('lobby-emu-bob', '甲乙丙丁戊己庚辛壬癸子丑寅卯辰巳午未申酉戌亥');
    await joinGame(game.id, opponent('冒充別人'));
    const live = await readRealtime(game.id);
    expect(live.players[lobbyAlice]).toMatchObject({ name: '大廳阿明', seat: 1 });
    expect(live.players[lobbyBob]).toMatchObject({ name: '甲乙丙丁戊己庚辛壬癸子丑寅卯辰巳午未申酉', seat: 2 });
    expect(await readDoc(game.id)).toMatchObject({ creatorId: lobbyAlice, opponentId: lobbyBob });
  });

  test('ONLINE-23 大廳帳號不是房間成員時不能出牌或讀取對局祕密', async () => {
    const game = await startedGame();
    await signInAsLobbyPlayer('lobby-emu-carol', '旁觀者');
    await expect(selectCards(game.id, ['move_right_1'])).rejects.toThrow();
    await expect(executeRound(game.id)).rejects.toThrow();
    await expect(get(ref(realtimeDb, `gameSecrets/${game.id}`))).rejects.toThrow(RTDB_DENIED);
    await expect(readRealtime(game.id)).rejects.toThrow(RTDB_DENIED);
    await as('alice');
    expect(await readRealtime(game.id)).toMatchObject({ status: 'ready', currentRound: 0 });
  });

  test('ONLINE-24 lobbyLogin 拒絕錯誤或偽造的票證', async () => {
    await signOut();
    const es256Header = Buffer.from(JSON.stringify({ alg: 'ES256', kid: 'forged' })).toString('base64url');
    const forged = `${es256Header}.${Buffer.from('{"sub":"x"}').toString('base64url')}.c2ln`;
    for (const ticket of [undefined, '', 'not-a-jwt', 'a.b.c', forged]) {
      await expect(exchangeLobbyTicket(ticket)).rejects.toMatchObject({ code: 'functions/unauthenticated' });
    }
  });
});
