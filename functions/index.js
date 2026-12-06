// 對局的所有寫入都由這裡執行；database.rules.json 與 firestore.rules 禁止客戶端寫入對局。
// 各玩家的出牌存在 gameSecrets/{gameId}/{uid}，只有本人讀得到，結算後刪除。
import { initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getDatabase, ServerValue } from 'firebase-admin/database';
import { FieldValue, getFirestore } from 'firebase-admin/firestore';
import { HttpsError, onCall } from 'firebase-functions/v2/https';
import { setGlobalOptions } from 'firebase-functions/v2';
import { createLobbyVerifier } from './lobby/lobbyAuth.js';
import {
  LobbyLoginError,
  lobbyLogin as exchangeLobbyTicket,
  lobbyPlayerName,
  playerNameFor
} from './lobby/lobbyLogin.js';
import { getCharacterById } from './shared/models/characters.js';
import {
  createPlayerState,
  initBoardState,
  resolveRound,
  validateSelection
} from './shared/services/roundEngine.js';

setGlobalOptions({ maxInstances: 10 });
initializeApp();

const GAME_ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;
const MAX_NAME_LENGTH = 20;
const ROUND_CLOSED = '遊戲不存在、回合已在執行或遊戲已結束';
// 大廳 src/games.json 的遊戲 id；大廳網址取自 LOBBY_ORIGIN，未設定時是 https://game.yanchen.app
const LOBBY_GAME_ID = 'auto-chess';

let verifier = null;
const lobbyVerifier = () => {
  verifier ??= createLobbyVerifier(LOBBY_GAME_ID);
  return verifier;
};

const rtdb = () => getDatabase();
const firestore = () => getFirestore();
const gameRef = (gameId) => rtdb().ref(`games/${gameId}`);
const secretsRef = (gameId) => rtdb().ref(`gameSecrets/${gameId}`);

const requireUid = (request) => {
  const uid = request.auth?.uid;
  if (!uid) throw new HttpsError('unauthenticated', '請先登入');
  return uid;
};

const requireGameId = (value) => {
  if (typeof value !== 'string' || !GAME_ID_PATTERN.test(value)) {
    throw new HttpsError('invalid-argument', '遊戲 ID 格式錯誤');
  }
  return value;
};

const requireName = (value) => {
  const name = typeof value === 'string' ? value.trim() : '';
  if (!name || [...name].length > MAX_NAME_LENGTH) {
    throw new HttpsError('invalid-argument', `玩家名稱須為 1～${MAX_NAME_LENGTH} 個字`);
  }
  return name;
};

// 大廳帳號一律用大廳暱稱（過長時截斷），不採用客戶端送來的名字
const resolvePlayerName = (request) => {
  const name = playerNameFor(request, request.data?.name);
  const isLobby = request.auth?.token?.lobby === true && name === request.auth.token.lobbyName;
  return requireName(isLobby ? lobbyPlayerName(name.trim(), MAX_NAME_LENGTH) : name);
};

const requireCharacter = (value) => {
  if (typeof value !== 'string' || !getCharacterById(value)) {
    throw new HttpsError('invalid-argument', '角色不存在');
  }
  return value;
};

// 讀取對局並確認呼叫者是成員；不是成員時與不存在回傳同一個錯誤，不透露對局是否存在
const readMemberGame = async (gameId, uid) => {
  const game = (await gameRef(gameId).get()).val();
  if (!game?.players?.[uid]) throw new HttpsError('not-found', '遊戲不存在');
  return game;
};

const publicGameDoc = (id, data) => ({
  id,
  creatorId: data.creatorId,
  creatorName: data.creatorName,
  creatorCharacter: data.creatorCharacter,
  opponentId: data.opponentId ?? null,
  opponentName: data.opponentName ?? null,
  opponentCharacter: data.opponentCharacter ?? null,
  status: data.status,
  winner: data.winner ?? null
});

// 用大廳票證換 Firebase 自訂登入 token；票證由伺服器以大廳公鑰驗證
export const lobbyLogin = onCall(async (request) => {
  try {
    return await exchangeLobbyTicket(request.data, { verifier: lobbyVerifier(), auth: getAuth() });
  } catch (error) {
    if (error instanceof LobbyLoginError) throw new HttpsError('unauthenticated', error.message);
    throw error;
  }
});

export const createGame = onCall(async (request) => {
  const uid = requireUid(request);
  const name = resolvePlayerName(request);
  const character = requireCharacter(request.data?.character);
  const docRef = firestore().collection('games').doc();

  // 先建 Realtime Database 再建 Firestore：加入者以 Firestore 找到對局時，即時節點已存在
  await gameRef(docRef.id).set({
    id: docRef.id,
    status: 'waiting',
    players: { [uid]: createPlayerState(uid, name, character, 1) },
    currentRound: 0,
    boardState: initBoardState(),
    lastUpdate: ServerValue.TIMESTAMP
  });
  const data = { creatorId: uid, creatorName: name, creatorCharacter: character, status: 'waiting', winner: null };
  await docRef.set({ ...data, createdAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() });
  return publicGameDoc(docRef.id, data);
});

// 同一位對手重複加入時視為重新連線，不改變對局
export const joinGame = onCall(async (request) => {
  const uid = requireUid(request);
  const gameId = requireGameId(request.data?.gameId);
  const name = resolvePlayerName(request);
  const character = requireCharacter(request.data?.character);
  const docRef = firestore().collection('games').doc(gameId);

  const { rejoin, data } = await firestore().runTransaction(async (transaction) => {
    const snapshot = await transaction.get(docRef);
    if (!snapshot.exists) throw new HttpsError('not-found', '遊戲不存在');
    const current = snapshot.data();
    if (current.creatorId === uid) throw new HttpsError('already-exists', '你已經加入了這個遊戲');
    if (current.opponentId === uid) return { rejoin: true, data: current };
    if (current.status !== 'waiting') throw new HttpsError('failed-precondition', '遊戲已開始或已結束');
    const joined = { opponentId: uid, opponentName: name, opponentCharacter: character, status: 'ready' };
    transaction.update(docRef, { ...joined, updatedAt: FieldValue.serverTimestamp() });
    return { rejoin: false, data: { ...current, ...joined } };
  });

  if (!rejoin) {
    await gameRef(gameId).update({
      status: 'ready',
      [`players/${uid}`]: createPlayerState(uid, name, character, 2),
      lastUpdate: ServerValue.TIMESTAMP
    });
  }
  return publicGameDoc(gameId, data);
});

export const submitCards = onCall(async (request) => {
  const uid = requireUid(request);
  const gameId = requireGameId(request.data?.gameId);
  const cardIds = request.data?.cardIds;
  const game = await readMemberGame(gameId, uid);
  if (game.status !== 'ready') throw new HttpsError('failed-precondition', '目前不能選牌');
  if (game.players[uid].isReady) throw new HttpsError('failed-precondition', '本回合已確認選牌');
  const invalid = validateSelection(game.players[uid], cardIds);
  if (invalid) throw new HttpsError('invalid-argument', invalid);

  const round = game.currentRound || 0;
  await secretsRef(gameId).child(uid).set({ round, cards: cardIds });

  const result = await gameRef(gameId).transaction((current) => {
    if (current === null) return null;
    const me = current.players?.[uid];
    if (current.status !== 'ready' || (current.currentRound || 0) !== round || !me || me.isReady) return undefined;
    return { ...current, players: { ...current.players, [uid]: { ...me, isReady: true } }, lastUpdate: Date.now() };
  });
  if (!result.committed || !result.snapshot.val()?.players?.[uid]?.isReady) {
    throw new HttpsError('failed-precondition', '回合已變更，請重新選牌');
  }
  return { round };
});

const recordResult = async (gameId, outcome) => {
  const db = firestore();
  await db.collection('game_moves').add({
    gameId,
    roundNumber: outcome.round,
    moves: outcome.actions,
    createdAt: FieldValue.serverTimestamp()
  });
  if (!outcome.isGameOver) return;
  await db.collection('games').doc(gameId).update({
    status: 'finished',
    winner: outcome.winner,
    updatedAt: FieldValue.serverTimestamp()
  });
  await db.collection('game_history').add({
    gameId,
    winner: outcome.winner,
    players: outcome.playerIds,
    totalRounds: outcome.round,
    endedAt: FieldValue.serverTimestamp()
  });
};

// 結算在 Realtime Database transaction 內完成：同時呼叫只有一次會寫入
export const executeRound = onCall(async (request) => {
  const uid = requireUid(request);
  const gameId = requireGameId(request.data?.gameId);
  const game = await readMemberGame(gameId, uid);
  if (Object.keys(game.players).length !== 2) throw new HttpsError('failed-precondition', '需要兩名玩家');
  if (game.status !== 'ready') throw new HttpsError('failed-precondition', ROUND_CLOSED);
  if (!Object.values(game.players).every((p) => p.isReady)) {
    throw new HttpsError('failed-precondition', '雙方都確認選牌後才能執行回合');
  }

  const secrets = (await secretsRef(gameId).get()).val() || {};
  let outcome = null;
  const result = await gameRef(gameId).transaction((current) => {
    if (current === null) return null;
    const round = current.currentRound || 0;
    const players = Object.values(current.players || {});
    if (current.status !== 'ready' || players.length !== 2 || !players.every((p) => p.isReady)) return undefined;
    const selections = {};
    for (const id of Object.keys(current.players)) {
      if (secrets[id]?.round !== round) return undefined;
      selections[id] = secrets[id].cards;
    }
    outcome = resolveRound(current, selections);
    return outcome.state;
  });
  if (!result.committed || !outcome) throw new HttpsError('failed-precondition', ROUND_CLOSED);

  await secretsRef(gameId).remove();
  await recordResult(gameId, outcome);
  return { round: outcome.round, actions: outcome.actions, isGameOver: outcome.isGameOver, winner: outcome.winner };
});
