// 棋盤畫面固定 x 往右、y 往下；座位 1 面向 +x，座位 2 面向 −x（見 roundEngine 的 facing）。
const SCREEN_DIRECTION = {
  1: { forward: 'right', backward: 'left', left: 'up', right: 'down' },
  2: { forward: 'left', backward: 'right', left: 'down', right: 'up' }
};

const ARROWS = {
  1: { up: '⬆️', down: '⬇️', left: '⬅️', right: '➡️' },
  2: { up: '⏫', down: '⏬', left: '⏪', right: '⏩' }
};

/**
 * 移動卡依玩家面向換成畫面上的箭頭；其他卡維持原本的圖示。
 * @param {{ type: string, direction?: string, range?: number, icon: string }} card
 * @param {number} [seat] 1 或 2；沒有座位時視為 1
 * @returns {string}
 */
export const cardIconForSeat = (card, seat) => {
  if (card.type !== 'movement') return card.icon;
  const screen = (SCREEN_DIRECTION[seat] || SCREEN_DIRECTION[1])[card.direction];
  const arrows = ARROWS[card.range] || ARROWS[1];
  return (screen && arrows[screen]) || card.icon;
};
