import { getCardById } from '../models/cards';
import { getAllCharacters, getCharacterById } from '../models/characters';
import {
  calculateAttackEffect,
  checkGameOver,
  drawCardsForPlayer,
  isValidMove
} from '../services/gameService';
import { boardWith, emptyBoard } from '../testSupport/gameFixtures';

jest.mock('../firebase/config', () => ({ db: {}, realtimeDb: {} }));

const CENTER = { x: 2, y: 2 };
const hits = (cardId, playerNumber) =>
  calculateAttackEffect(emptyBoard(), CENTER, getCardById(cardId), playerNumber).map(
    ({ x, y }) => `${x},${y}`
  );

describe('角色與卡牌', () => {
  test('RULE-01 三名角色的生命值與魔力值', () => {
    expect(getAllCharacters().map(({ id, health, mana }) => [id, health, mana])).toEqual([
      ['warrior', 120, 80],
      ['mage', 80, 120],
      ['rogue', 90, 100]
    ]);
  });

  test('RULE-02 卡池中的每張卡都存在', () => {
    getAllCharacters().forEach(({ cardPool }) => {
      expect(cardPool.map((cardId) => getCardById(cardId)?.id)).toEqual(cardPool);
    });
  });

  test('RULE-03 抽到的卡都來自角色卡池，而且不重複', () => {
    const drawn = drawCardsForPlayer('rogue').map((card) => card.id);
    expect(new Set(drawn).size).toBe(drawn.length);
    expect(getCharacterById('rogue').cardPool).toEqual(expect.arrayContaining(drawn));
  });

  test('RULE-G1 缺口：說明寫抽 10 張，實際 8、8、9 張', () => {
    const counts = ['warrior', 'mage', 'rogue'].map((id) => drawCardsForPlayer(id, 10).length);
    expect(counts).toEqual([8, 8, 9]);
  });
});

describe('移動與攻擊範圍', () => {
  test('RULE-04 不能移出棋盤，也不能移到有人的格子', () => {
    const right = getCardById('move_right_1');
    expect(isValidMove(emptyBoard(), CENTER, right, 1)).toBe(true);
    expect(isValidMove(emptyBoard(), { x: 4, y: 2 }, right, 1)).toBe(false);
    expect(isValidMove(boardWith({ bob: { x: 3, y: 2 } }), CENTER, right, 1)).toBe(false);
  });

  test('RULE-05 冰霜新星打周圍 8 格，棋盤外的格子不計', () => {
    expect(hits('attack_frost_nova', 1)).toHaveLength(8);
    const corner = calculateAttackEffect(
      emptyBoard(),
      { x: 0, y: 0 },
      getCardById('attack_frost_nova'),
      1
    );
    expect(corner).toHaveLength(3);
  });

  test('RULE-G2 缺口：前進是上下移動，不會靠近左右兩端的對手', () => {
    const forward = getCardById('move_forward_1');
    const blockedBelow = boardWith({ bob: { x: 2, y: 3 } });
    const blockedRight = boardWith({ bob: { x: 3, y: 2 } });
    expect(isValidMove(blockedBelow, CENTER, forward, 1)).toBe(false);
    expect(isValidMove(blockedRight, CENTER, forward, 1)).toBe(true);
  });

  test('RULE-G3 缺口：前進往下，前方攻擊卻往上，兩位玩家都相反', () => {
    expect(hits('attack_straight_line', 1)).toContain('2,1');
    expect(hits('attack_straight_line', 1)).not.toContain('2,3');
    expect(hits('attack_straight_line', 2)).toContain('2,3');
    expect(hits('attack_straight_line', 2)).not.toContain('2,1');
  });

  test('RULE-G4 缺口：直線斬擊寫前方兩格，其中一格是自己所在格', () => {
    expect(hits('attack_straight_line', 1).sort()).toEqual(['2,1', '2,2']);
  });
});

describe('勝負', () => {
  test('RULE-06 生命值歸零者輸', () => {
    expect(checkGameOver({ a: { health: 0 }, b: { health: 5 } })).toEqual({
      isOver: true,
      winner: 'b'
    });
    expect(checkGameOver({ a: { health: 1 }, b: { health: 5 } }).isOver).toBe(false);
  });

  test('RULE-G5 缺口：同時歸零沒有平手，排序在後的玩家獲勝', () => {
    expect(checkGameOver({ a: { health: 0 }, b: { health: 0 } }).winner).toBe('b');
  });
});
