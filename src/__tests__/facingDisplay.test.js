import { cardIconForSeat } from '../utils/facingDisplay';
import { getCardById } from '../models/cards';
import { calculateNewPosition } from '../services/roundEngine';

const ARROW_DELTA = {
  '⬆️': [0, -1], '⬇️': [0, 1], '⬅️': [-1, 0], '➡️': [1, 0],
  '⏫': [0, -2], '⏬': [0, 2], '⏪': [-2, 0], '⏩': [2, 0]
};
const MOVES = ['forward', 'backward', 'left', 'right'].flatMap((d) => [`move_${d}_1`, `move_${d}_2`]);

describe('選牌面板的移動箭頭依面向顯示', () => {
  test.each([1, 2])('座位 %i：箭頭方向與結算的位移一致', (seat) => {
    const from = { x: 2, y: 2 };
    MOVES.forEach((id) => {
      const card = getCardById(id);
      const to = calculateNewPosition(from, card, seat);
      expect([id, ARROW_DELTA[cardIconForSeat(card, seat)]]).toEqual([id, [to.x - from.x, to.y - from.y]]);
    });
  });

  test('攻擊卡維持原圖示', () => {
    const card = getCardById('attack_bash');
    expect(cardIconForSeat(card, 2)).toBe(card.icon);
  });
});
