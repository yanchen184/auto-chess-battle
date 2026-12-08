// L4 代理指標：固定種子的無頭自對打，守住「會思考的一方明顯贏隨機出牌」與「出牌有變化」。
// 完整量測用 node scripts/selfplay.mjs，結果與合格區間記在 openspec/baseline-report.md。
import { getCharacterById } from '../models/characters';
import { legalSelections, lookaheadBot, playMatch, randomBot, runSeries, seededRandom, usageEntropy } from '../services/selfPlay';
import { createPlayerState } from '../services/roundEngine';

const strong = (random) => lookaheadBot(random, { samples: 8 });

describe('自對打工具', () => {
  test('SELFPLAY-01 合法出牌都通過 validateSelection，且涵蓋 1～3 張', () => {
    const rogue = createPlayerState('r', 'R', 'rogue', 1);
    const selections = legalSelections(rogue);
    expect(new Set(selections.map((s) => s.length))).toEqual(new Set([1, 2, 3]));
    selections.forEach((s) => s.forEach((id) => expect(getCharacterById('rogue').cardPool).toContain(id)));
    expect(legalSelections({ ...rogue, mana: 0 })).toEqual([]);
  });

  test('SELFPLAY-02 同種子同結果', () => {
    const play = () => {
      const random = seededRandom(3);
      return playMatch({ characterA: 'mage', characterB: 'rogue', botA: randomBot(random), botB: randomBot(random) });
    };
    const first = play();
    expect(play()).toEqual(first);
  });

  test('SELFPLAY-03 熵：只出一張為 0，平均分配為 1', () => {
    expect(usageEntropy(['a', 'a'], ['a', 'b'])).toBe(0);
    expect(usageEntropy(['a', 'b'], ['a', 'b'])).toBeCloseTo(1);
  });
});

describe('L4 代理指標', () => {
  test.each(['warrior', 'mage', 'rogue'])('PROXY-01 %s：前瞻 bot 對隨機 bot 勝率 ≥ 70%%、出牌熵 ≥ 0.7、不打滿回合上限', (character) => {
    const report = runSeries({ n: 16, seed: 21, characterX: character, characterY: character, makeBotX: strong, makeBotY: randomBot });
    expect(report.xWinRate).toBeGreaterThanOrEqual(0.7);
    expect(report.cardEntropyX).toBeGreaterThanOrEqual(0.7);
    expect(report.limitRate).toBe(0);
  });
});
