// 無頭自對打報告：node scripts/selfplay.mjs [每組局數]，輸出 JSON 到 stdout
import { lookaheadBot, randomBot, runSeries } from '../src/services/selfPlay.js';

const n = Number(process.argv[2] ?? 200);
const CHARACTERS = ['warrior', 'mage', 'rogue'];
const strong = (random) => lookaheadBot(random, { samples: 12 });
const report = { n, skill: [], mirror: [], matchups: [] };
let seed = 1;
for (const c of CHARACTERS) {
  report.skill.push(runSeries({ n, seed: seed++, characterX: c, characterY: c, makeBotX: strong, makeBotY: randomBot }));
  report.mirror.push(runSeries({ n, seed: seed++, characterX: c, characterY: c, makeBotX: strong, makeBotY: strong }));
}
for (let i = 0; i < CHARACTERS.length; i++) {
  for (let j = i + 1; j < CHARACTERS.length; j++) {
    report.matchups.push(runSeries({ n, seed: seed++, characterX: CHARACTERS[i], characterY: CHARACTERS[j], makeBotX: strong, makeBotY: strong }));
  }
}
console.log(JSON.stringify(report, null, 2));
