/**
 * 正式環境 pixel-match 取景：兩位玩家從 game.yanchen.app 大廳登入進自走棋，打完 5 回合。
 * 預設：A 用 1440 桌機、B 用 390 手機。進入自走棋大廳時截 A（lobby-1440）與 B（lobby-390）；第 3 回合 A（戰士）確認出牌後截 game-1440；結算時截 A（result-1440）與 B（result-390）。
 * --a-mobile：A 改用 390 手機情境（isMobile、觸控），只在第 3 回合 A 確認出牌後截 game-390（與目標稿同為戰士視角）。
 * 帳號暱稱與信箱在截圖前一律模糊，截圖前檢查畫面上沒有未模糊的帳號文字。
 *
 *   node tests/production/pixelmatch.mjs --accounts <帳號 JSON> --out <輸出目錄> [--a-mobile]
 *
 * 輸出：預設 lobby-1440.png、lobby-390.png、game-1440.png、result-1440.png、result-390.png；--a-mobile 輸出 game-390.png；以及 measure-<模式>.json（各區塊 boundingBox、字級、水平溢出）。
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { chromium, expect } from '@playwright/test';

const { values: args } = parseArgs({ options: { accounts: { type: 'string' }, out: { type: 'string' }, 'a-mobile': { type: 'boolean', default: false } } });
if (!args.accounts || !args.out) {
  console.error('用法：node tests/production/pixelmatch.mjs --accounts <帳號 JSON> --out <輸出目錄>');
  process.exit(2);
}

const LOBBY = 'https://game.yanchen.app';
const LOGIN_PAGE = /\/login(\.html)?$/;
const OUT = args.out;
const A_MOBILE = args['a-mobile'];
const accounts = JSON.parse(readFileSync(args.accounts, 'utf8'));
const SECRETS = [accounts.a.name, accounts.a.email, accounts.b.name, accounts.b.email].filter(Boolean);
const DESKTOP = { width: 1440, height: 900 };
const MOBILE = { width: 390, height: 844 };
const BLOCKS = ['pm-topbar', 'pm-round', 'pm-hud-self', 'pm-hud-foe', 'pm-board', 'pm-cards', 'pm-confirm', 'pm-log', 'pm-status', 'pm-result', 'pm-result-avatar', 'pm-play-again', 'pm-back-home', 'pm-lobby-title', 'pm-lobby-subtitle', 'pm-lobby-form', 'pm-lobby-account', 'pm-lobby-create', 'pm-lobby-divider', 'pm-lobby-input', 'pm-lobby-join', 'pm-lobby-features', 'pm-lobby-version'];

/** 與 tests/production/video.mjs 相同的 5 回合劇本，戰士獲勝 */
const ROUNDS = [
  { a: ['前進2格', '橫掃'], b: ['火球術', '冰霜新星', '閃電鏈'] },
  { a: ['前進1格', '橫掃', '猛擊'], b: ['前進1格', '隕石術'] },
  { a: ['左移1格', '直線斬擊', '猛擊'], b: ['前進1格', '隕石術'] },
  { a: ['後退1格', '猛擊'], b: ['右移1格', '冰霜新星'] },
  { a: ['猛擊', '橫掃'], b: ['隕石術'] },
];

/** 帳號文字所在元素與帳密輸入框一律模糊 */
function maskSetup(secrets) {
  const MASK = 'blur(8px)';
  const scan = () => {
    if (!document.body) return;
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      if (secrets.some((s) => n.nodeValue.includes(s)) && n.parentElement) n.parentElement.style.filter = MASK;
    }
  };
  window.__leaks = () => {
    scan();
    const found = [];
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      if (!secrets.some((s) => n.nodeValue.includes(s))) continue;
      const box = n.parentElement.getBoundingClientRect();
      if (box.width === 0 || box.height === 0) continue;
      let blurred = false;
      for (let p = n.parentElement; p; p = p.parentElement) if (getComputedStyle(p).filter.includes('blur')) blurred = true;
      if (!blurred) found.push(n.parentElement.tagName);
    }
    return found;
  };
  const install = () => {
    const style = document.createElement('style');
    style.textContent = `input[type=email],input[name=email],input[type=password],input[name=password]{filter:${MASK}!important}`;
    document.head.appendChild(style);
    scan();
    new MutationObserver(scan).observe(document.body, { subtree: true, childList: true, characterData: true });
  };
  if (document.body) install();
  else document.addEventListener('DOMContentLoaded', install);
}

const measure = {};

async function capture(page, name) {
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(800);
  const leaks = await page.evaluate(() => window.__leaks());
  if (leaks.length) throw new Error(`${name} 畫面有未模糊的帳號文字`);
  await page.screenshot({ path: `${OUT}/${name}.png` });
  measure[name] = await page.evaluate((ids) => {
    const out = { scrollWidth: document.documentElement.scrollWidth, innerWidth: window.innerWidth, blocks: {} };
    for (const id of ids) {
      const el = document.querySelector(`[data-testid="${id}"]`);
      if (!el) continue;
      const r = el.getBoundingClientRect();
      out.blocks[id] = { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height), fontSize: parseFloat(getComputedStyle(el).fontSize) };
    }
    return out;
  }, BLOCKS);
}

async function newPlayer(browser, mobile) {
  const context = await browser.newContext(mobile
    ? { viewport: MOBILE, locale: 'zh-TW', isMobile: true, hasTouch: true, deviceScaleFactor: 2 }
    : { viewport: DESKTOP, locale: 'zh-TW' });
  await context.addInitScript(maskSetup, SECRETS);
  return context;
}

async function loginAndEnter(context, account) {
  const lobby = await context.newPage();
  await lobby.goto(`${LOBBY}/login.html`);
  const form = lobby.locator('#form-login');
  await form.locator('input[name=email]').fill(account.email);
  await form.locator('input[name=password]').fill(account.password);
  await form.locator('button[type=submit]').click();
  await lobby.waitForURL((url) => !LOGIN_PAGE.test(url.pathname));
  if (new URL(lobby.url()).pathname !== '/') await lobby.goto(`${LOBBY}/`);
  const play = lobby.locator('a.btn-play[data-game="auto-chess"]').first();
  await expect(play).toBeVisible({ timeout: 20000 });
  const [game] = await Promise.all([context.waitForEvent('page'), play.click()]);
  await game.waitForLoadState('domcontentloaded');
  await expect(game.getByTestId('lobby-account-panel')).toHaveAttribute('data-status', 'signed-in', { timeout: 20000 });
  return game;
}

async function playCards(page, names) {
  await expect(page.getByText(/已選擇卡牌 \(0\/3\)/)).toBeVisible({ timeout: 30000 });
  const hand = page.getByText('可用卡牌', { exact: true }).locator('..');
  for (const name of names) await hand.getByText(name, { exact: true }).first().click();
  await page.getByRole('button', { name: '確認選擇' }).click();
  await expect(page.getByRole('button', { name: '已確認' })).toBeVisible({ timeout: 20000 });
}

async function run(browser) {
  const ctxA = await newPlayer(browser, A_MOBILE);
  const a = await loginAndEnter(ctxA, accounts.a);
  if (!A_MOBILE) await capture(a, 'lobby-1440');
  await a.getByRole('button', { name: '創建新遊戲' }).click();
  await a.getByText('戰士', { exact: true }).first().click();
  await a.getByRole('button', { name: '創建新遊戲' }).click();
  await a.waitForURL(/#\/game\/[^/]+$/);
  const gameId = decodeURIComponent(a.url().split('#/game/')[1]);

  const ctxB = await newPlayer(browser, true);
  const b = await loginAndEnter(ctxB, accounts.b);
  if (!A_MOBILE) await capture(b, 'lobby-390');
  await b.locator('#gameId').fill(gameId);
  await b.getByRole('button', { name: '加入遊戲' }).click();
  await b.getByText('法師', { exact: true }).first().click();
  await b.getByRole('button', { name: '加入遊戲' }).click();
  await b.waitForURL(new RegExp(`#/game/${gameId}$`));

  for (const [index, round] of ROUNDS.entries()) {
    await playCards(a, round.a);
    if (index === 2) await capture(a, A_MOBILE ? 'game-390' : 'game-1440');
    await playCards(b, round.b);
    await expect(a.getByText('雙方已確認，可以執行回合')).toBeVisible({ timeout: 20000 });
    await a.getByRole('button', { name: '執行回合' }).click();
    if (index < ROUNDS.length - 1) {
      await expect(a.getByText(/已選擇卡牌 \(0\/3\)/)).toBeVisible({ timeout: 30000 });
      await expect(b.getByText(/已選擇卡牌 \(0\/3\)/)).toBeVisible({ timeout: 30000 });
    }
  }
  await expect(a.getByText('勝利！')).toBeVisible({ timeout: 30000 });
  await expect(b.getByText('失敗！')).toBeVisible({ timeout: 30000 });
  if (!A_MOBILE) {
    await capture(a, 'result-1440');
    await capture(b, 'result-390');
  }
  for (const ctx of [ctxA, ctxB]) await ctx.close();
}

mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome' });
try {
  await run(browser);
  writeFileSync(`${OUT}/measure-${A_MOBILE ? 'a-mobile' : 'default'}.json`, `${JSON.stringify(measure, null, 2)}\n`);
  console.log(`取景完成：${OUT}`);
} catch (error) {
  console.error(error);
  process.exitCode = 1;
} finally {
  await browser.close();
}
