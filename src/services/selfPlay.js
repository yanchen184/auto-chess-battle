// 無頭自對打：用測試用 bot 直接呼叫 resolveRound 打完整局，量化局長、勝率、先後手與出牌多樣性。
// bot 只讀公開狀態（雙方位置、生命、魔力、角色），不讀對手這回合的出牌。
import { getCardById } from '../models/cards.js';
import { getCharacterById } from '../models/characters.js';
import { MAX_SELECTED_CARDS, createPlayerState, initBoardState, resolveRound, validateSelection } from './roundEngine.js';

export const ROUND_LIMIT = 60;

/** mulberry32：帶種子的亂數，同種子同結果 */
export function seededRandom(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const pick = (random, list) => list[Math.floor(random() * list.length)];

/** 依卡池順序列出所有合法出牌（1～3 張、魔力足夠） */
export function legalSelections(player) {
  const pool = getCharacterById(player.character).cardPool;
  const result = [];
  const walk = (start, chosen) => {
    if (chosen.length > 0 && validateSelection(player, chosen) === null) result.push(chosen);
    if (chosen.length === MAX_SELECTED_CARDS) return;
    for (let i = start; i < pool.length; i++) walk(i + 1, [...chosen, pool[i]]);
  };
  walk(0, []);
  return result;
}

export function newMatch(characterA, characterB) {
  const players = {
    a: createPlayerState('a', 'A', characterA, 1),
    b: createPlayerState('b', 'B', characterB, 2)
  };
  return { id: 'sim', status: 'ready', players, currentRound: 0, boardState: initBoardState(), moveHistory: [] };
}

const distance = (p, q) => Math.abs(p.x - q.x) + Math.abs(p.y - q.y);

const opponentOf = (game, id) => Object.keys(game.players).find((other) => other !== id);

/** 隨機 bot：從合法出牌中均勻抽一個 */
export const randomBot = (random) => (game, id) => pick(random, legalSelections(game.players[id]));

/**
 * 前瞻 bot：每個候選出牌對上 samples 個對手可能出牌（從對手的合法出牌抽樣），
 * 評分「造成傷害 − 受到傷害」，再以擊倒對手、剩餘魔力與雙方距離（越近越好）加權。samples 越多越強。
 * caution 介於 0～1：0 取平均，1 取最壞情況，中間值兩者加權。
 */
export const lookaheadBot = (random, { samples = 12, caution = 0 } = {}) => (game, id) => {
  const enemy = opponentOf(game, id);
  const mine = legalSelections(game.players[id]);
  const theirs = legalSelections(game.players[enemy]);
  const replies = Array.from({ length: samples }, () => pick(random, theirs));
  let best = null;
  let bestScore = -Infinity;
  for (const selection of mine) {
    const values = replies.map((reply) => {
      const { state } = resolveRound(game, { [id]: selection, [enemy]: reply }, 0);
      const dealt = game.players[enemy].health - state.players[enemy].health;
      const taken = game.players[id].health - state.players[id].health;
      return dealt - taken
        + (state.players[enemy].health === 0 ? 100 : 0) - (state.players[id].health === 0 ? 100 : 0)
        + state.players[id].mana * 0.05
        - distance(state.players[id].position, state.players[enemy].position);
    });
    const mean = values.reduce((s, v) => s + v, 0) / values.length;
    let score = (1 - caution) * mean + caution * Math.min(...values);
    // 同分時隨機打破，避免永遠出同一組
    score += random() * 0.01;
    if (score > bestScore) {
      bestScore = score;
      best = selection;
    }
  }
  return best;
};

/** 打一局。回傳勝者（'a'、'b'、null 平手、'limit' 超過回合上限）、回合數與雙方出過的卡 */
export function playMatch({ characterA, characterB, botA, botB }) {
  let game = newMatch(characterA, characterB);
  const used = { a: [], b: [] };
  while (game.currentRound < ROUND_LIMIT) {
    const selections = { a: botA(game, 'a'), b: botB(game, 'b') };
    used.a.push(...selections.a);
    used.b.push(...selections.b);
    const result = resolveRound(game, selections, 0);
    game = result.state;
    if (result.isGameOver) return { winner: result.winner, rounds: game.currentRound, used, game };
  }
  return { winner: 'limit', rounds: game.currentRound, used, game };
}

const quantile = (sorted, q) => sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))];

/** 正規化熵：0 表示永遠出同一張，1 表示卡池每張一樣多 */
export function usageEntropy(cardIds, pool) {
  const counts = pool.map((id) => cardIds.filter((c) => c === id).length);
  const total = counts.reduce((s, c) => s + c, 0);
  if (total === 0 || pool.length < 2) return 0;
  const h = counts.filter((c) => c > 0).reduce((s, c) => s - (c / total) * Math.log(c / total), 0);
  return h / Math.log(pool.length);
}

/**
 * 跑 n 局並彙整。座位交替：偶數局 X 坐座位 1，奇數局 Y 坐座位 1，
 * 所以 xWinRate 不受先後手影響，seat1WinRate 另外量先後手。
 */
export function runSeries({ n, seed, characterX, characterY, makeBotX, makeBotY }) {
  const random = seededRandom(seed);
  const rounds = [];
  let xWins = 0;
  let seat1Wins = 0;
  let draws = 0;
  let limits = 0;
  const usedX = [];
  for (let i = 0; i < n; i++) {
    const xFirst = i % 2 === 0;
    const match = playMatch(xFirst
      ? { characterA: characterX, characterB: characterY, botA: makeBotX(random), botB: makeBotY(random) }
      : { characterA: characterY, characterB: characterX, botA: makeBotY(random), botB: makeBotX(random) });
    const xSeat = xFirst ? 'a' : 'b';
    rounds.push(match.rounds);
    usedX.push(...match.used[xSeat]);
    if (match.winner === 'limit') limits += 1;
    else if (match.winner === null) draws += 1;
    else {
      if (match.winner === xSeat) xWins += 1;
      if (match.winner === 'a') seat1Wins += 1;
    }
  }
  const sorted = [...rounds].sort((p, q) => p - q);
  const decided = n - draws - limits;
  const poolX = getCharacterById(characterX).cardPool;
  return {
    n,
    characterX,
    characterY,
    xWinRate: xWins / n,
    xWinRateOfDecided: decided ? xWins / decided : null,
    seat1WinRateOfDecided: decided ? seat1Wins / decided : null,
    drawRate: draws / n,
    limitRate: limits / n,
    rounds: { min: sorted[0], p10: quantile(sorted, 0.1), median: quantile(sorted, 0.5), p90: quantile(sorted, 0.9), max: sorted[sorted.length - 1] },
    cardEntropyX: usageEntropy(usedX, poolX),
    cardShareX: Object.fromEntries(poolX.map((id) => [id, usedX.filter((c) => c === id).length / Math.max(1, usedX.length)])),
    cardNames: Object.fromEntries(poolX.map((id) => [id, getCardById(id).name]))
  };
}
