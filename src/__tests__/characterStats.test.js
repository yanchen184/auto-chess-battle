import { computeCharacterStats } from '../services/characterStats';

const game = (overrides) => ({
  creatorId: 'alice',
  creatorCharacter: 'warrior',
  opponentId: 'bob',
  opponentCharacter: 'mage',
  winner: 'alice',
  ...overrides
});

const byId = (stats) => Object.fromEntries(stats.map((entry) => [entry.id, entry]));

describe('角色勝率統計', () => {
  test('STATS-01 依勝者累計兩邊角色的勝敗與勝率', () => {
    const stats = byId(computeCharacterStats([game(), game({ winner: 'bob' }), game({ opponentCharacter: 'rogue' })]));
    expect(stats.warrior).toMatchObject({ wins: 2, losses: 1 });
    expect(stats.warrior.winRate).toBeCloseTo(66.67, 1);
    expect(stats.mage).toMatchObject({ wins: 1, losses: 1, winRate: 50 });
    expect(stats.rogue).toMatchObject({ wins: 0, losses: 1, winRate: 0 });
  });

  test('STATS-02 沒有勝者或勝者不是對局玩家時不計入；沒有對局的角色勝率為 null', () => {
    const stats = byId(computeCharacterStats([game({ winner: null }), game({ winner: 'carol' })]));
    expect(Object.values(stats).every((entry) => entry.wins === 0 && entry.losses === 0)).toBe(true);
    expect(stats.warrior.winRate).toBeNull();
  });

  test('STATS-03 同角色對戰時勝敗各記一次', () => {
    const stats = byId(computeCharacterStats([game({ opponentCharacter: 'warrior' })]));
    expect(stats.warrior).toMatchObject({ wins: 1, losses: 1, winRate: 50 });
  });
});
