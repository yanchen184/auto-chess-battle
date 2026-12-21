/**
 * 產生 pixel-match 對照圖：目標稿｜改前｜改後 三欄並排，等高縮放，每欄上方標題。
 *
 *   node scripts/pixel-compare.mjs --after docs/pixel-match/after-r4 [--names game-1440,game-390,result-1440,result-390]
 *
 * 讀 docs/pixel-match/targets/<名>.png、before/<名>.png、<after>/<名>.png，寫到 docs/pixel-match/compare/<名>.png。
 */
import { existsSync, readFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { chromium } from '@playwright/test';

const { values: args } = parseArgs({
  options: { after: { type: 'string' }, names: { type: 'string', default: 'game-1440,game-390,result-1440,result-390' } },
});
if (!args.after) {
  console.error('用法：node scripts/pixel-compare.mjs --after <改後目錄> [--names a,b]');
  process.exit(2);
}

const ROOT = 'docs/pixel-match';
const COLUMN_HEIGHT = 820;
const dataUrl = (path) => `data:image/png;base64,${readFileSync(path).toString('base64')}`;

const browser = await chromium.launch();
try {
  const page = await browser.newPage({ deviceScaleFactor: 1 });
  for (const name of args.names.split(',')) {
    const columns = [
      ['目標稿', `${ROOT}/targets/${name}.png`],
      ['改前', `${ROOT}/before/${name}.png`],
      ['改後（正式站）', `${args.after}/${name}.png`],
    ];
    for (const [, path] of columns) if (!existsSync(path)) throw new Error(`缺少 ${path}`);
    const cells = columns.map(([label, path]) => `<figure><figcaption>${label}</figcaption><img src="${dataUrl(path)}"></figure>`).join('');
    await page.setContent(`<style>
      body{margin:0;background:#11141c;font-family:"Microsoft JhengHei","Noto Sans TC",sans-serif}
      main{display:inline-flex;gap:16px;padding:12px}
      figure{margin:0}
      figcaption{color:#f2c14e;font-size:24px;margin:0 0 8px}
      img{height:${COLUMN_HEIGHT}px;display:block}
    </style><main>${cells}</main>`);
    await page.evaluate(() => Promise.all([...document.images].map((img) => img.decode())));
    await page.locator('main').screenshot({ path: `${ROOT}/compare/${name}.png` });
    console.log(`compare/${name}.png`);
  }
} finally {
  await browser.close();
}
