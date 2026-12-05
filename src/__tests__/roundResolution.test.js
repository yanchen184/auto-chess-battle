import { addDoc, updateDoc } from 'firebase/firestore';
import { get, runTransaction, update } from 'firebase/database';
import { executeRound } from '../services/gameService';
import { match, player } from '../testSupport/gameFixtures';

jest.mock('../firebase/config', () => ({ db: {}, realtimeDb: {} }));
jest.mock('firebase/firestore');
jest.mock('firebase/database');

// 以記憶體中的對局執行一回合，回傳寫回資料庫的內容。
const play = async (players, overrides) => {
  runTransaction.mockResolvedValue({ committed: true, snapshot: { val: () => 'executing' } });
  get.mockResolvedValue({ exists: () => true, val: () => match(players, overrides) });
  update.mockResolvedValue();
  updateDoc.mockResolvedValue();
  addDoc.mockResolvedValue({});
  await executeRound('game-1');
  return update.mock.calls[update.mock.calls.length - 1][1];
};

const alice = (overrides) => player('alice', 'warrior', overrides);
const bob = (overrides) => player('bob', 'mage', { position: { x: 4, y: 2 }, ...overrides });

describe('回合結算', () => {
  test('ROUND-01 先移動再攻擊，並扣除魔力與生命值', async () => {
    const result = await play([
      alice({ position: { x: 2, y: 3 }, selectedCards: ['attack_straight_line', 'move_right_1'] }),
      bob({ position: { x: 3, y: 2 } })
    ]);
    expect(result.players.alice).toMatchObject({ position: { x: 3, y: 3 }, mana: 45 });
    expect(result.players.bob.health).toBe(50);
  });

  test('ROUND-02 回合結束後清空選牌與準備狀態，回合數加 1', async () => {
    const result = await play([alice({ selectedCards: ['move_right_1'] }), bob()]);
    expect(result).toMatchObject({ status: 'ready', currentRound: 1 });
    expect(result.players.alice).toMatchObject({ selectedCards: [], isReady: false });
  });

  test('ROUND-03 生命值歸零後對局結束並記錄勝者', async () => {
    const result = await play([
      alice({ position: { x: 3, y: 3 }, selectedCards: ['attack_straight_line'] }),
      bob({ position: { x: 3, y: 2 }, health: 30 })
    ]);
    expect(result).toMatchObject({ status: 'finished', winner: 'alice' });
  });

  test('ROUND-04 只有一位玩家時不能執行', async () => {
    jest.spyOn(console, 'error').mockImplementation(() => {});
    await expect(play([alice()])).rejects.toThrow('需要兩名玩家');
  });

  test('ROUND-G1 缺口：魔力不足仍可出牌，魔力只會降到 0', async () => {
    const result = await play([
      alice({ position: { x: 3, y: 3 }, mana: 0, selectedCards: ['attack_straight_line'] }),
      bob({ position: { x: 3, y: 2 } })
    ]);
    expect(result.players.alice.mana).toBe(0);
    expect(result.players.bob.health).toBe(50);
  });

  test('ROUND-G2 缺口：可使用不屬於角色的卡，也不限 3 張', async () => {
    const result = await play([
      alice({ position: { x: 3, y: 3 }, selectedCards: Array(4).fill('attack_backstab') }),
      bob({ position: { x: 3, y: 2 }, health: 1000 })
    ]);
    const attacks = result.moveHistory[0].actions.filter((action) => action.type === 'attack');
    expect(attacks).toHaveLength(4);
  });

  test('ROUND-G3 缺口：雙方都沒有準備也能執行回合', async () => {
    const result = await play([alice({ isReady: false }), bob({ isReady: false })]);
    expect(result.currentRound).toBe(1);
  });

  test('ROUND-G4 缺口：先手能走進後手所在格，重疊後打不到先手', async () => {
    const result = await play([
      alice({ position: { x: 3, y: 2 }, selectedCards: ['move_right_1'] }),
      bob({ selectedCards: ['attack_frost_nova', 'attack_straight_line'] })
    ]);
    expect(result.players.alice.position).toEqual(result.players.bob.position);
    expect(result.players.alice.health).toBe(120);
  });

  test('ROUND-05 玩家編號依座位，不受玩家 ID 排列順序影響', async () => {
    const middle = { seat: 1, position: { x: 2, y: 2 }, selectedCards: ['move_right_1'] };
    const first = await play([alice(middle), bob({ seat: 2 })]);
    const second = await play([bob({ seat: 2 }), alice(middle)]);
    expect(first.players.alice.position.x).toBe(3);
    expect(second.players.alice.position.x).toBe(3);
  });

  test('ROUND-G6 缺口：魔力不會回復', async () => {
    const result = await play([alice({ mana: 5 }), bob()]);
    expect(result.players.alice.mana).toBe(5);
  });
});
