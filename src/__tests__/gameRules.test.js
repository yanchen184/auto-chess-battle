import { getCardById } from '../models/cards';
import { getAllCharacters, getCharacterById } from '../models/characters';
import {
  calculateAttackEffect,
  checkGameOver,
  drawCardsForPlayer,
  isValidMove
} from '../services/gameService';
import { calculateNewPosition } from '../services/roundEngine';
import { boardWith, emptyBoard } from '../testSupport/gameFixtures';


const CENTER = { x: 2, y: 2 };
const hits = (cardId, playerNumber) =>
  calculateAttackEffect(emptyBoard(), CENTER, getCardById(cardId), playerNumber).map(
    ({ x, y }) => `${x},${y}`
  );

describe('角色與卡牌', () => {
  test('RULE-01 三名角色的生命值與魔力值', () => {
    expect(getAllCharacters().map(({ id, health, mana }) => [id, health, mana])).toEqual([
      ['warrior', 180, 80],
      ['mage', 130, 120],
      ['rogue', 140, 100]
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

  test('RULE-12 每回合拿到整個卡池：戰士 8、法師 8、盜賊 9 張（原 RULE-G1）', () => {
    const counts = ['warrior', 'mage', 'rogue'].map((id) => drawCardsForPlayer(id, 10).length);
    expect(counts).toEqual([8, 8, 9]);
  });
});

describe('移動與攻擊範圍', () => {
  test('RULE-04 不能移出棋盤，也不能移到有人的格子', () => {
    const forward = getCardById('move_forward_1');
    expect(isValidMove(emptyBoard(), CENTER, forward, 1)).toBe(true);
    expect(isValidMove(emptyBoard(), { x: 4, y: 2 }, forward, 1)).toBe(false);
    expect(isValidMove(boardWith({ bob: { x: 3, y: 2 } }), CENTER, forward, 1)).toBe(false);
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

  test('RULE-07 前進朝向對手：玩家 1 往右、玩家 2 往左（原 RULE-G2）', () => {
    const at = (cardId, playerNumber) =>
      calculateNewPosition(CENTER, getCardById(cardId), playerNumber);
    expect(at('move_forward_1', 1)).toEqual({ x: 3, y: 2 });
    expect(at('move_forward_1', 2)).toEqual({ x: 1, y: 2 });
    expect(at('move_backward_1', 1)).toEqual({ x: 1, y: 2 });
    expect(at('move_backward_1', 2)).toEqual({ x: 3, y: 2 });
    expect(at('move_left_1', 1)).toEqual({ x: 2, y: 1 });
    expect(at('move_right_1', 1)).toEqual({ x: 2, y: 3 });
    expect(at('move_left_1', 2)).toEqual({ x: 2, y: 3 });
    expect(at('move_right_1', 2)).toEqual({ x: 2, y: 1 });
    expect(isValidMove(boardWith({ bob: { x: 3, y: 2 } }), CENTER, getCardById('move_forward_1'), 1)).toBe(false);
  });

  test('RULE-08 前方攻擊與前進同方向（原 RULE-G3）', () => {
    expect(hits('attack_bash', 1)).toEqual(['3,2']);
    expect(hits('attack_bash', 2)).toEqual(['1,2']);
    expect(hits('attack_sweep', 1).sort()).toEqual(['2,2', '3,1', '3,2', '3,3']);
    expect(hits('attack_sweep', 2).sort()).toEqual(['1,1', '1,2', '1,3', '2,2']);
  });

  test('RULE-09 起始位置前進兩次後，前方攻擊打得到對手', () => {
    const p1 = { x: 0, y: 2 };
    const p2 = { x: 4, y: 2 };
    const p1Next = calculateNewPosition(p1, getCardById('move_forward_1'), 1);
    const p2Next = calculateNewPosition(p2, getCardById('move_forward_2'), 2);
    expect([p1Next, p2Next]).toEqual([{ x: 1, y: 2 }, { x: 2, y: 2 }]);
    const board = boardWith({ alice: p1Next, bob: p2Next });
    const bash = calculateAttackEffect(board, p1Next, getCardById('attack_bash'), 1);
    expect(bash).toEqual([expect.objectContaining({ x: 2, y: 2, hit: true })]);
  });

  test('RULE-11 毒襲打前方一格與自己所在格，說明與範圍一致（原 RULE-G4）', () => {
    expect(getCardById('attack_poison_strike').description).toBe('對正前方一格與自己所在格造成傷害');
    expect(hits('attack_poison_strike', 1).sort()).toEqual(['2,2', '3,2']);
    expect(hits('attack_poison_strike', 2).sort()).toEqual(['1,2', '2,2']);
    // 冰霜新星「周圍所有格子」與刀扇的圖形中心為 0，表示中心是自己所在格
    expect(getCardById('attack_frost_nova').pattern[1][1]).toBe(0);
    expect(getCardById('attack_fan_of_knives').pattern[1][1]).toBe(0);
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

  test('RULE-10 雙方同時歸零為平手，沒有勝者（原 RULE-G5）', () => {
    expect(checkGameOver({ a: { health: 0 }, b: { health: 0 } })).toEqual({ isOver: true, winner: null });
    expect(checkGameOver({ b: { health: 0 }, a: { health: 0 } })).toEqual({ isOver: true, winner: null });
  });
});
