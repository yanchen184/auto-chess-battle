// 回合規則與結算。畫面與 server/src/game.js 的伺服器結算共用同一份。
import { getCardById } from '../models/cards.js';
import { getCharacterById } from '../models/characters.js';

export const BOARD_SIZE = 5;
export const MAX_SELECTED_CARDS = 3;

export const initBoardState = () =>
  Array.from({ length: BOARD_SIZE }, () =>
    Array.from({ length: BOARD_SIZE }, () => ({ playerId: null, entityType: null }))
  );

const inBoard = (x, y) => x >= 0 && x < BOARD_SIZE && y >= 0 && y < BOARD_SIZE;

// 朝向依 src/utils/gameLogic.js：玩家 1 在左側面向右（+x），玩家 2 在右側面向左（−x）。
// 前後沿 x 軸；左右沿 y 軸（y 向下增加，面向右時左手邊是 −y）。
const facing = (playerNumber) => (playerNumber === 1 ? 1 : -1);

export const calculateNewPosition = (currentPosition, card, playerNumber) => {
  if (!card || card.type !== 'movement') {
    return null;
  }
  const { x, y } = currentPosition;
  const sign = facing(playerNumber);
  const offsets = {
    forward: [sign * card.range, 0],
    backward: [-sign * card.range, 0],
    left: [0, -sign * card.range],
    right: [0, sign * card.range]
  };
  const offset = offsets[card.direction];
  if (!offset) {
    return null;
  }
  const newX = x + offset[0];
  const newY = y + offset[1];
  return inBoard(newX, newY) ? { x: newX, y: newY } : null;
};

export const isValidMove = (boardState, playerPosition, card, playerNumber) => {
  const newPosition = calculateNewPosition(playerPosition, card, playerNumber);
  if (!newPosition) {
    return false;
  }
  return boardState[newPosition.y][newPosition.x].playerId === null;
};

export const calculateAttackEffect = (boardState, playerPosition, card, playerNumber) => {
  if (!card || card.type !== 'attack' || !card.pattern) {
    return [];
  }
  // 3×3 範圍中心是自己所在格；第 0 列是面向的前方一格，第 0 欄是左手邊。
  const { x, y } = playerPosition;
  const sign = facing(playerNumber);
  const attackerId = inBoard(x, y) ? boardState[y][x].playerId : null;
  const affectedPositions = [];
  for (let row = 0; row < 3; row++) {
    for (let col = 0; col < 3; col++) {
      const targetX = x + sign * (1 - row);
      const targetY = y + sign * (col - 1);
      if (card.pattern[row]?.[col] === 1 && inBoard(targetX, targetY)) {
        const target = boardState[targetY][targetX];
        affectedPositions.push({
          x: targetX,
          y: targetY,
          damage: card.damage,
          hit: target.playerId !== null && target.playerId !== attackerId
        });
      }
    }
  }
  return affectedPositions;
};

// 雙方同時歸零時，該回合造成傷害較多者勝；傷害相同為平手（winner 為 null）。
// damageDealt：玩家 ID → 該回合造成的傷害，未提供時同時歸零一律平手。
export const checkGameOver = (players, damageDealt = {}) => {
  if (!players) return { isOver: false, winner: null };
  const playerIds = Object.keys(players);
  if (playerIds.length !== 2) return { isOver: false, winner: null };
  const alive = playerIds.filter((id) => players[id].health > 0);
  if (alive.length === 2) return { isOver: false, winner: null };
  if (alive.length === 1) return { isOver: true, winner: alive[0] };
  const [first, second] = playerIds.map((id) => damageDealt[id] || 0);
  if (first === second) return { isOver: true, winner: null };
  return { isOver: true, winner: first > second ? playerIds[0] : playerIds[1] };
};

// 檢查一位玩家這回合的出牌：1～3 張、不重複、都在角色卡池內、魔力總和不超過目前魔力。
// 回傳錯誤訊息；合法時回傳 null。
export const validateSelection = (player, cardIds) => {
  if (!Array.isArray(cardIds) || cardIds.length === 0 || cardIds.length > MAX_SELECTED_CARDS) {
    return `每回合須選 1～${MAX_SELECTED_CARDS} 張卡`;
  }
  if (new Set(cardIds).size !== cardIds.length) {
    return '同一張卡不能重複選';
  }
  const character = getCharacterById(player.character);
  if (!character || !cardIds.every((id) => typeof id === 'string' && character.cardPool.includes(id))) {
    return '只能使用自己角色卡池中的卡';
  }
  const totalCost = cardIds.reduce((sum, id) => sum + getCardById(id).manaCost, 0);
  if (totalCost > player.mana) {
    return '魔力不足';
  }
  return null;
};

// 回合結束回復角色初始魔力的一半（無條件捨去），不超過初始魔力。
export const recoverMana = (player) => {
  const maxMana = getCharacterById(player.character)?.mana ?? player.mana;
  return Math.min(player.mana + Math.floor(maxMana / 2), maxMana);
};

// 玩家編號依座位：建立者為 1、加入者為 2；沒有座位資料時依讀取順序
const seatOrder = (players) => {
  const seatOf = (id) => players[id].seat || Object.keys(players).indexOf(id) + 1;
  const playerIds = Object.keys(players).sort((a, b) => seatOf(a) - seatOf(b));
  return { seatOf, playerIds };
};

/**
 * 依雙方這回合的出牌結算，回傳結算後的對局狀態，不改動傳入的物件。
 * @param {object} gameData Realtime Database 中的對局節點
 * @param {Object<string, string[]>} selections 玩家 ID → 這回合出的卡牌 ID
 * @param {number} now 時間戳
 */
export const resolveRound = (gameData, selections, now = Date.now()) => {
  const players = JSON.parse(JSON.stringify(gameData.players || {}));
  const { seatOf, playerIds } = seatOrder(players);
  if (playerIds.length !== 2) {
    throw new Error('需要兩名玩家');
  }

  const cardsOf = (playerId) => (selections[playerId] || []).map(getCardById).filter(Boolean);
  const boardState = initBoardState();
  playerIds.forEach((playerId) => {
    const { x, y } = players[playerId].position;
    boardState[y][x] = { playerId, entityType: 'player' };
  });
  const moves = [];

  // 先處理移動，依座位順序；不能走進有人的格子
  for (const playerId of playerIds) {
    const player = players[playerId];
    for (const card of cardsOf(playerId).filter((c) => c.type === 'movement')) {
      const newPosition = calculateNewPosition(player.position, card, seatOf(playerId));
      if (newPosition && isValidMove(boardState, player.position, card, seatOf(playerId))) {
        moves.push({ type: 'move', playerId, cardId: card.id, from: player.position, to: newPosition, timestamp: now });
        boardState[player.position.y][player.position.x] = { playerId: null, entityType: null };
        boardState[newPosition.y][newPosition.x] = { playerId, entityType: 'player' };
        player.position = newPosition;
        player.mana = Math.max(0, player.mana - card.manaCost);
      }
    }
  }

  // 再以移動後的位置處理攻擊
  const attacks = [];
  const damageDealt = Object.fromEntries(playerIds.map((id) => [id, 0]));
  for (const playerId of playerIds) {
    const player = players[playerId];
    for (const card of cardsOf(playerId).filter((c) => c.type === 'attack')) {
      const affectedPositions = calculateAttackEffect(boardState, player.position, card, seatOf(playerId));
      if (affectedPositions.length === 0) continue;
      attacks.push({ type: 'attack', playerId, cardId: card.id, position: player.position, affectedPositions, timestamp: now });
      player.mana = Math.max(0, player.mana - card.manaCost);
      for (const pos of affectedPositions) {
        const targetId = boardState[pos.y][pos.x].playerId;
        if (targetId && targetId !== playerId) {
          damageDealt[playerId] += card.damage;
          players[targetId].health = Math.max(0, players[targetId].health - card.damage);
        }
      }
    }
  }

  const actions = [...moves, ...attacks];
  const round = (gameData.currentRound || 0) + 1;
  const gameOver = checkGameOver(players, damageDealt);
  playerIds.forEach((id) => {
    const { selectedCards, ...publicState } = players[id];
    players[id] = { ...publicState, mana: recoverMana(publicState), isReady: false };
  });

  return {
    state: {
      ...gameData,
      status: gameOver.isOver ? 'finished' : 'ready',
      players,
      boardState,
      moveHistory: [...(gameData.moveHistory || []), { round, actions }],
      currentRound: round,
      lastUpdate: now,
      ...(gameOver.isOver ? { winner: gameOver.winner } : {})
    },
    actions,
    round,
    playerIds,
    isGameOver: gameOver.isOver,
    winner: gameOver.winner
  };
};

// 建立玩家初始資料；座位 1 在左側中間，座位 2 在右側中間
export const createPlayerState = (id, name, characterId, seat) => {
  const characterData = getCharacterById(characterId);
  return {
    id,
    name,
    character: characterId,
    characterData,
    seat,
    position: seat === 1 ? { x: 0, y: 2 } : { x: BOARD_SIZE - 1, y: 2 },
    health: characterData.health,
    mana: characterData.mana,
    isReady: false
  };
};
