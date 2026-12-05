import { resolveRound, validateSelection } from '../services/roundEngine';
import { match, player } from '../testSupport/gameFixtures';

// 以 fixture 中各玩家的 selectedCards 當作這回合的出牌，回傳結算後的對局狀態
const play = (players, overrides) => {
  const game = match(players, overrides);
  const selections = Object.fromEntries(
    Object.values(game.players).map((p) => [p.id, p.selectedCards || []])
  );
  return resolveRound(game, selections).state;
};

const alice = (overrides) => player('alice', 'warrior', overrides);
const bob = (overrides) => player('bob', 'mage', { position: { x: 4, y: 2 }, ...overrides });

describe('回合結算', () => {
  test('ROUND-01 先移動再攻擊，並扣除魔力與生命值', () => {
    const result = play([
      alice({ position: { x: 2, y: 3 }, selectedCards: ['attack_straight_line', 'move_right_1'] }),
      bob({ position: { x: 3, y: 2 } })
    ]);
    expect(result.players.alice).toMatchObject({ position: { x: 3, y: 3 }, mana: 45 });
    expect(result.players.bob.health).toBe(50);
  });

  test('ROUND-02 回合結束後移除選牌、清除準備狀態，回合數加 1', () => {
    const result = play([alice({ selectedCards: ['move_right_1'] }), bob()]);
    expect(result).toMatchObject({ status: 'ready', currentRound: 1 });
    expect(result.players.alice.isReady).toBe(false);
    expect(result.players.alice).not.toHaveProperty('selectedCards');
  });

  test('ROUND-03 生命值歸零後對局結束並記錄勝者', () => {
    const result = play([
      alice({ position: { x: 3, y: 3 }, selectedCards: ['attack_straight_line'] }),
      bob({ position: { x: 3, y: 2 }, health: 30 })
    ]);
    expect(result).toMatchObject({ status: 'finished', winner: 'alice' });
  });

  test('ROUND-04 只有一位玩家時不能執行', () => {
    expect(() => play([alice()])).toThrow('需要兩名玩家');
  });

  test('ROUND-05 玩家編號依座位，不受玩家 ID 排列順序影響', () => {
    const middle = { seat: 1, position: { x: 2, y: 2 }, selectedCards: ['move_right_1'] };
    const first = play([alice(middle), bob({ seat: 2 })]);
    const second = play([bob({ seat: 2 }), alice(middle)]);
    expect(first.players.alice.position.x).toBe(3);
    expect(second.players.alice.position.x).toBe(3);
  });

  test('ROUND-09 結算不改動傳入的對局資料', () => {
    const game = match([alice({ position: { x: 2, y: 2 } }), bob()]);
    const before = JSON.stringify(game);
    resolveRound(game, { alice: ['move_right_1'], bob: [] });
    expect(JSON.stringify(game)).toBe(before);
  });

  test('ROUND-G4 缺口：先手能走進後手所在格，重疊後打不到先手', () => {
    const result = play([
      alice({ position: { x: 3, y: 2 }, selectedCards: ['move_right_1'] }),
      bob({ selectedCards: ['attack_frost_nova', 'attack_straight_line'] })
    ]);
    expect(result.players.alice.position).toEqual(result.players.bob.position);
    expect(result.players.alice.health).toBe(120);
  });

  test('ROUND-G6 缺口：魔力不會回復', () => {
    const result = play([alice({ mana: 5 }), bob()]);
    expect(result.players.alice.mana).toBe(5);
  });
});

// 伺服器在 submitCards 以 validateSelection 擋下不合法的出牌
describe('出牌檢查', () => {
  test('ROUND-06 魔力總和超過目前魔力時拒絕', () => {
    expect(validateSelection(alice({ mana: 24 }), ['attack_straight_line'])).toBe('魔力不足');
    expect(validateSelection(alice({ mana: 25 }), ['attack_straight_line'])).toBeNull();
  });

  test('ROUND-07 不屬於角色卡池、重複或超過 3 張時拒絕', () => {
    expect(validateSelection(alice(), ['attack_backstab'])).toBe('只能使用自己角色卡池中的卡');
    expect(validateSelection(alice(), ['move_left_1', 'move_left_1'])).toBe('同一張卡不能重複選');
    expect(validateSelection(alice(), ['move_forward_1', 'move_left_1', 'move_right_1', 'move_backward_1']))
      .toBe('每回合須選 1～3 張卡');
  });

  test('ROUND-08 沒有出牌或格式錯誤時拒絕', () => {
    expect(validateSelection(alice(), [])).toBe('每回合須選 1～3 張卡');
    expect(validateSelection(alice(), 'move_left_1')).toBe('每回合須選 1～3 張卡');
    expect(validateSelection(alice(), [{ id: 'move_left_1' }])).toBe('只能使用自己角色卡池中的卡');
  });
});
