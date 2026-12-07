/**
 * 正式環境驗收：大廳 game.yanchen.app 的自走棋卡片按「開始遊戲」，新分頁開 autochess.yanchen.app 且已是大廳身分。
 * 用既有大廳帳號登入，桌機 1440×900 與手機 390×844 各跑一次。
 *
 *   node tests/production/card-entry.mjs --out docs/screenshots/production --email <信箱> --password <密碼> --name <暱稱>
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { chromium, expect } from '@playwright/test';

const { values: args } = parseArgs({
  options: { out: { type: 'string' }, email: { type: 'string' }, password: { type: 'string' }, name: { type: 'string' } },
});
if (!args.out || !args.email || !args.password || !args.name) {
  console.error('用法：node tests/production/card-entry.mjs --out <截圖目錄> --email <信箱> --password <密碼> --name <暱稱>');
  process.exit(2);
}

const LOBBY = 'https://game.yanchen.app';
const GAME = 'https://autochess.yanchen.app';
const VIEWPORTS = [
  { label: '1440', viewport: { width: 1440, height: 900 }, mobile: false },
  { label: '390', viewport: { width: 390, height: 844 }, mobile: true },
];

async function checkViewport(browser, { label, viewport, mobile }, n) {
  const context = await browser.newContext({ viewport, locale: 'zh-TW', ...(mobile ? { isMobile: true, hasTouch: true } : {}) });
  const errors = [];
  context.on('page', (p) => p.on('pageerror', (e) => errors.push(e.message)));
  const page = await context.newPage();

  await page.goto(`${LOBBY}/login.html`);
  const form = page.locator('#form-login');
  await form.locator('input[name=email]').fill(args.email);
  await form.locator('input[name=password]').fill(args.password);
  await form.locator('button[type=submit]').click();
  await page.waitForURL((url) => !/\/login(\.html)?$/.test(url.pathname));

  await page.goto(`${LOBBY}/`);
  const play = page.locator('a.btn-play[data-game="auto-chess"]').first();
  await expect(play).toHaveAttribute('href', `${GAME}/`);
  await play.scrollIntoViewIfNeeded();
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${args.out}/p${n}-lobby-card-live-${label}.png` });

  const [game] = await Promise.all([context.waitForEvent('page'), play.click()]);
  await game.waitForLoadState('domcontentloaded');
  await expect(game).toHaveURL(`${GAME}/`);
  await expect(game.getByTestId('lobby-account-panel')).toHaveAttribute('data-status', 'signed-in', { timeout: 20000 });
  await expect(game.getByTestId('lobby-player-name')).toHaveText(args.name);
  await game.waitForTimeout(500);
  await game.screenshot({ path: `${args.out}/p${n + 1}-card-opened-game-${label}.png` });

  await context.close();
  return { viewport: label, href: `${GAME}/`, signedInAs: args.name, pageErrors: errors };
}

mkdirSync(args.out, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome' });
try {
  const results = [];
  for (const [i, v] of VIEWPORTS.entries()) results.push(await checkViewport(browser, v, 20 + i * 2));
  const report = { checkedAt: new Date().toISOString(), lobby: LOBBY, game: GAME, results };
  writeFileSync(`${args.out}/card-entry.json`, `${JSON.stringify(report, null, 2)}\n`);
  console.log(JSON.stringify(report, null, 2));
  if (results.some((r) => r.pageErrors.length)) process.exitCode = 1;
} finally {
  await browser.close();
}
