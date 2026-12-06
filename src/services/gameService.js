import { doc, collection, getDoc, onSnapshot, query, where, orderBy, limit } from 'firebase/firestore';
import { ref, onValue } from 'firebase/database';
import { httpsCallable } from 'firebase/functions';
import { db, realtimeDb, functions } from '../firebase/config';
import { getCardById } from '../models/cards';
import { getCharacterById } from '../models/characters';

export {
  calculateAttackEffect,
  checkGameOver,
  isValidMove,
  validateSelection
} from './roundEngine';

// 建立、加入、選牌與結算都由 functions/index.js 執行；規則禁止客戶端直接寫入對局
const GAMES_COLLECTION = 'games';
const GAME_MOVES_COLLECTION = 'game_moves';

const call = async (name, data) => (await httpsCallable(functions, name)(data)).data;

// 用大廳票證換 Firebase 自訂登入 token：回傳 { token, uid, name }
export const exchangeLobbyTicket = (ticket) => call('lobbyLogin', { ticket });

// 玩家身分取自登入的 auth uid，不由參數決定
export const createGame = ({ creatorName, creatorCharacter }) =>
  call('createGame', { name: creatorName, character: creatorCharacter });

// 同一位對手重複加入時視為重新連線
export const joinGame = (gameId, { playerName, playerCharacter }) =>
  call('joinGame', { gameId, name: playerName, character: playerCharacter });

// 出牌只存在本人能讀的 gameSecrets/{gameId}/{uid}；對局節點只顯示 isReady
export const selectCards = (gameId, cardIds) => call('submitCards', { gameId, cardIds });

export const executeRound = (gameId) => call('executeRound', { gameId });

export const getGame = async (gameId) => {
  const gameSnapshot = await getDoc(doc(db, GAMES_COLLECTION, gameId));
  if (!gameSnapshot.exists()) {
    throw new Error('遊戲不存在');
  }
  return { id: gameId, ...gameSnapshot.data() };
};

export const subscribeToGame = (gameId, callback) =>
  onValue(ref(realtimeDb, `games/${gameId}`), (snapshot) => {
    const gameData = snapshot.val();
    if (gameData) {
      callback(gameData);
    }
  });

// 本人這回合已確認的出牌；沒有時回傳 null
export const subscribeToOwnSelection = (gameId, uid, callback) =>
  onValue(ref(realtimeDb, `gameSecrets/${gameId}/${uid}`), (snapshot) => callback(snapshot.val()));

export const subscribeToGameDoc = (gameId, callback) =>
  onSnapshot(doc(db, GAMES_COLLECTION, gameId), (snapshot) => {
    if (snapshot.exists()) {
      callback({ id: snapshot.id, ...snapshot.data() });
    }
  });

export const drawCardsForPlayer = (playerCharacterId, count = 10) => {
  const character = getCharacterById(playerCharacterId);
  if (!character) {
    throw new Error('找不到角色資料');
  }
  const shuffledCardPool = [...character.cardPool].sort(() => 0.5 - Math.random());
  return shuffledCardPool
    .slice(0, Math.min(count, character.cardPool.length))
    .map((cardId) => getCardById(cardId))
    .filter(Boolean);
};

// 尚未實作：建立查詢後回傳空陣列
export const getPlayerGames = async (playerId, status = 'all', limitCount = 10) => {
  const filters = [where('players', 'array-contains', playerId)];
  if (status !== 'all') filters.push(where('status', '==', status));
  query(collection(db, GAMES_COLLECTION), ...filters, orderBy('updatedAt', 'desc'), limit(limitCount));
  return [];
};

// 尚未實作：建立查詢後回傳空陣列
export const getGameHistory = async (gameId) => {
  query(collection(db, GAME_MOVES_COLLECTION), where('gameId', '==', gameId), orderBy('roundNumber', 'asc'));
  return [];
};
