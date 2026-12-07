/**
 * 對局規則：建立、加入、選牌、結算。純函式，傳入目前狀態、回傳新狀態，不改動傳入的物件。
 * 結算規則與畫面共用 src/services/roundEngine.js。
 */
import { getCharacterById } from '../../src/models/characters.js';
import { createPlayerState, initBoardState, resolveRound, validateSelection } from '../../src/services/roundEngine.js';

export const GAME_ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;
const GAME_ID_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
const GAME_ID_LENGTH = 10;

export class GameError extends Error {
  constructor(status, message) {
    super(message);
    this.name = 'GameError';
    this.status = status;
  }
}

export function newGameId(random = (bytes) => crypto.getRandomValues(bytes)) {
  const bytes = random(new Uint8Array(GAME_ID_LENGTH));
  return Array.from(bytes, (byte) => GAME_ID_ALPHABET[byte % GAME_ID_ALPHABET.length]).join('');
}

export function requireGameId(value) {
  if (typeof value !== 'string' || !GAME_ID_PATTERN.test(value)) throw new GameError(400, '遊戲 ID 格式錯誤');
  return value;
}

export function requireCharacter(value) {
  if (typeof value !== 'string' || !getCharacterById(value)) throw new GameError(400, '角色不存在');
  return value;
}

/** 建立者坐座位 1，等待對手。 */
export function createGame(gameId, account, character, now = Date.now()) {
  return {
    id: gameId,
    status: 'waiting',
    creatorId: account.id,
    players: { [account.id]: createPlayerState(account.id, account.name, requireCharacter(character), 1) },
    currentRound: 0,
    boardState: initBoardState(),
    createdAt: now,
    lastUpdate: now,
  };
}

/** 回傳 { game, rejoined }；同一位對手再加入視為重新連線，不改變對局。 */
export function joinGame(game, account, character, now = Date.now()) {
  if (!game) throw new GameError(404, '遊戲不存在');
  if (game.creatorId === account.id) throw new GameError(409, '你已經加入了這個遊戲');
  if (game.players[account.id]) return { game, rejoined: true };
  if (game.status !== 'waiting') throw new GameError(409, '遊戲已開始或已結束');
  const player = createPlayerState(account.id, account.name, requireCharacter(character), 2);
  return {
    game: { ...game, status: 'ready', opponentId: account.id, players: { ...game.players, [account.id]: player }, lastUpdate: now },
    rejoined: false,
  };
}

/** 不是成員與不存在回同一個錯誤，不透露對局是否存在。 */
export function requireMember(game, playerId) {
  if (!game?.players?.[playerId]) throw new GameError(404, '遊戲不存在');
  return game.players[playerId];
}

/** 回傳 { game, secrets }；出牌只存在 secrets，對局狀態只標記 isReady。 */
export function submitCards(game, secrets, playerId, cardIds, now = Date.now()) {
  const player = requireMember(game, playerId);
  if (game.status !== 'ready') throw new GameError(409, '目前不能選牌');
  if (player.isReady) throw new GameError(409, '本回合已確認選牌');
  const invalid = validateSelection(player, cardIds);
  if (invalid) throw new GameError(400, invalid);
  return {
    game: { ...game, players: { ...game.players, [playerId]: { ...player, isReady: true } }, lastUpdate: now },
    secrets: { ...secrets, [playerId]: { round: game.currentRound, cards: [...cardIds] } },
  };
}

/** 雙方都確認後結算；回傳 resolveRound 的結果，結算後出牌紀錄清空。 */
export function executeRound(game, secrets, playerId, now = Date.now()) {
  requireMember(game, playerId);
  const ids = Object.keys(game.players);
  if (ids.length !== 2) throw new GameError(409, '需要兩名玩家');
  if (game.status !== 'ready') throw new GameError(409, '回合已在執行或遊戲已結束');
  if (!ids.every((id) => game.players[id].isReady && secrets[id]?.round === game.currentRound)) {
    throw new GameError(409, '雙方都確認選牌後才能執行回合');
  }
  const selections = Object.fromEntries(ids.map((id) => [id, secrets[id].cards]));
  return resolveRound(game, selections, now);
}

/** 對局索引用的摘要：誰建立、誰加入、用什麼角色、目前狀態與勝者。 */
export function summarize(game) {
  const creator = game.players[game.creatorId];
  const opponent = game.opponentId ? game.players[game.opponentId] : null;
  return {
    id: game.id,
    creatorId: game.creatorId,
    creatorName: creator.name,
    creatorCharacter: creator.character,
    opponentId: opponent?.id ?? null,
    opponentName: opponent?.name ?? null,
    opponentCharacter: opponent?.character ?? null,
    status: game.status,
    winner: game.winner ?? null,
    createdAt: game.createdAt,
    updatedAt: game.lastUpdate,
  };
}
