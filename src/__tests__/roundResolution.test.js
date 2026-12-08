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
  test('ROUND-01 先移動再攻擊，扣除魔力與生命值後回復魔力', () => {
    const result = play([
      alice({ position: { x: 1, y: 2 }, mana: 40, selectedCards: ['attack_straight_line', 'move_forward_1'] }),
      bob({ position: { x: 3, y: 2 } })
    ]);
    // 40 − 10 − 25 = 5，回合結束回復 floor(80 / 2) = 40；法師 130 − 30 = 100
    expect(result.players.alice).toMatchObject({ position: { x: 2, y: 2 }, mana: 45 });
    expect(result.players.bob.health).toBe(100);
  });

  test('ROUND-02 回合結束後移除選牌、清除準備狀態，回合數加 1', () => {
    const result = play([alice({ selectedCards: ['move_right_1'] }), bob()]);
    expect(result).toMatchObject({ status: 'ready', currentRound: 1 });
    expect(result.players.alice.isReady).toBe(false);
    expect(result.players.alice).not.toHaveProperty('selectedCards');
  });

  test('ROUND-03 生命值歸零後對局結束並記錄勝者', () => {
    const result = play([
      alice({ position: { x: 2, y: 2 }, selectedCards: ['attack_straight_line'] }),
      bob({ position: { x: 3, y: 2 }, health: 30 })
    ]);
    expect(result).toMatchObject({ status: 'finished', winner: 'alice' });
  });

  test('ROUND-04 只有一位玩家時不能執行', () => {
    expect(() => play([alice()])).toThrow('需要兩名玩家');
  });

  test('ROUND-05 玩家編號依座位，不受玩家 ID 排列順序影響', () => {
    const middle = { seat: 1, position: { x: 2, y: 2 }, selectedCards: ['move_forward_1'] };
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

  test('ROUND-13 先手不能走進後手所在格，移動無效不扣魔力（原 ROUND-G4）', () => {
    const result = play([
      alice({ position: { x: 3, y: 2 }, selectedCards: ['move_forward_1'] }),
      bob({ selectedCards: ['attack_frost_nova'] })
    ]);
    expect(result.players.alice.position).toEqual({ x: 3, y: 2 });
    expect(result.players.alice.mana).toBe(80);
    expect(result.players.alice.health).toBe(160);
    expect(result.moveHistory[0].actions.filter((a) => a.type === 'move')).toEqual([]);
  });

  test('ROUND-14 移動依座位順序處理：後手不能走進先手剛走到的格子', () => {
    const result = play([
      alice({ position: { x: 1, y: 2 }, selectedCards: ['move_forward_1'] }),
      bob({ position: { x: 3, y: 2 }, selectedCards: ['move_forward_1'] })
    ]);
    expect(result.players.alice.position).toEqual({ x: 2, y: 2 });
    expect(result.players.bob.position).toEqual({ x: 3, y: 2 });
    expect(result.boardState[2][2].playerId).toBe('alice');
    expect(result.boardState[2][3].playerId).toBe('bob');
    expect(result.boardState[2][1].playerId).toBeNull();
  });

  test('ROUND-15 雙方同時歸零時，該回合造成傷害較多者勝（直線斬擊 30 < 火球術 35）', () => {
    const result = play([
      alice({ position: { x: 2, y: 2 }, health: 30, selectedCards: ['attack_straight_line'] }),
      bob({ position: { x: 3, y: 2 }, health: 30, selectedCards: ['attack_fireball'] })
    ]);
    expect(result.status).toBe('finished');
    expect(result.players.alice.health).toBe(0);
    expect(result.players.bob.health).toBe(0);
    expect(result.winner).toBe('bob');
  });

  test('ROUND-16 雙方同時歸零且造成傷害相同時平手', () => {
    const result = play([
      alice({ position: { x: 2, y: 2 }, health: 30, selectedCards: ['attack_straight_line'] }),
      player('bob', 'warrior', { seat: 2, position: { x: 3, y: 2 }, health: 30, selectedCards: ['attack_straight_line'] })
    ]);
    expect(result.status).toBe('finished');
    expect(result.winner).toBeNull();
  });

  test('ROUND-10 回合結束回復初始魔力的一半，不超過初始魔力（原 ROUND-G6）', () => {
    const low = play([alice({ mana: 5 }), bob({ mana: 100 })]);
    expect(low.players.alice.mana).toBe(45);
    expect(low.players.bob.mana).toBe(120);
    const full = play([alice(), bob()]);
    expect(full.players.alice.mana).toBe(80);
  });

  test('ROUND-11 終局回合也回復魔力', () => {
    const result = play([
      alice({ position: { x: 2, y: 2 }, mana: 25, selectedCards: ['attack_straight_line'] }),
      bob({ position: { x: 3, y: 2 }, health: 30 })
    ]);
    expect(result).toMatchObject({ status: 'finished', winner: 'alice' });
    expect(result.players.alice.mana).toBe(40);
  });

  test('ROUND-12 攻擊紀錄中自己所在格不算命中', () => {
    const result = play([
      alice({ position: { x: 2, y: 2 }, selectedCards: ['attack_straight_line'] }),
      bob({ position: { x: 3, y: 2 } })
    ]);
    const [attack] = result.moveHistory[0].actions;
    expect(attack.affectedPositions).toEqual([
      expect.objectContaining({ x: 3, y: 2, hit: true }),
      expect.objectContaining({ x: 2, y: 2, hit: false })
    ]);
    expect(result.players.alice.health).toBe(180);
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
