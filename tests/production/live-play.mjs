/**
 * 正式站三引擎對局驗收：兩位玩家從 game.yanchen.app 大廳卡片進自走棋，打完 5 回合到結算。
 * 玩家 A 用 1440×900 桌機視窗、玩家 B 用 390×844 手機視窗，chromium／firefox／webkit 各打一局。
 * 記錄 console error、pageerror、失敗請求（requestfailed 與 HTTP ≥ 400）、白畫面檢查，截圖前模糊帳號文字。
 *
 *   LIVE_ACCOUNTS_FILE=<帳號 JSON> node tests/production/live-play.mjs --out <輸出目錄> [--engines chromium,firefox,webkit]
 *
 * 輸出：<引擎>/portal-1440.png、portal-390.png、lobby-1440.png、lobby-390.png、game-1440.png、game-390.png、
 * result-1440.png、result-390.png，以及 report.json（各引擎結果與錯誤清單，不含帳號資料）。
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { chromium, firefox, webkit, expect } from '@playwright/test';

const { values: args } = parseArgs({
  options: { out: { type: 'string' }, engines: { type: 'string', default: 'chromium,firefox,webkit' } },
});
const ACCOUNTS_FILE = process.env.LIVE_ACCOUNTS_FILE;
if (!args.out || !ACCOUNTS_FILE) {
  console.error('用法：LIVE_ACCOUNTS_FILE=<帳號 JSON> node tests/production/live-play.mjs --out <輸出目錄> [--engines chromium,firefox,webkit]');
  process.exit(2);
}

const LOBBY = 'https://game.yanchen.app';
const GAME_ORIGIN = 'https://autochess.yanchen.app';
const LOGIN_PAGE = /\/login(\.html)?$/;
const ENGINES = { chromium, firefox, webkit };
const accounts = JSON.parse(readFileSync(ACCOUNTS_FILE, 'utf8'));
const SECRETS = [accounts.a.name, accounts.a.email, accounts.b.name, accounts.b.email].filter(Boolean);
const DESKTOP = { width: 1440, height: 900 };
const MOBILE = { width: 390, height: 844 };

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

/** 錯誤訊息裡若出現帳號字串，換成遮罩，避免寫進 report.json */
function scrub(text) {
  return SECRETS.reduce((acc, s) => acc.split(s).join('<帳號>'), String(text)).slice(0, 300);
}

function watch(page, player, issues) {
  page.on('console', (msg) => {
    if (msg.type() === 'error') issues.console.push({ player, url: scrub(page.url()), text: scrub(msg.text()) });
  });
  page.on('pageerror', (err) => issues.pageerror.push({ player, text: scrub(err.message) }));
  page.on('requestfailed', (req) => {
    issues.requestfailed.push({ player, url: scrub(req.url()), error: scrub(req.failure()?.errorText ?? '') });
  });
  page.on('response', (res) => {
    if (res.status() >= 400) issues.http.push({ player, url: scrub(res.url()), status: res.status() });
  });
}

/** 手機視窗是否被內容撐寬（isMobile 下 innerWidth 會跟著內容變寬） */
async function overflow(page) {
  return page.evaluate((width) => Math.max(window.innerWidth, document.documentElement.scrollWidth) > width, MOBILE.width);
}

/** 捲到頂（與截圖同一位置）時，確認列是否蓋住任何一張卡牌 */
async function confirmBarCoversCards(page) {
  return page.evaluate(() => {
    window.scrollTo(0, 0);
    const bar = document.querySelector('[data-testid="pm-confirm-bar"]')?.getBoundingClientRect();
    if (!bar) return false;
    return [...document.querySelectorAll('[data-testid="pm-cards"] button[aria-pressed]')].some((card) => {
      const r = card.getBoundingClientRect();
      return r.bottom > bar.top && r.top < bar.bottom && r.right > bar.left && r.left < bar.right;
    });
  });
}

/** 白畫面：#root 沒有可見內容 */
async function whiteScreen(page) {
  return page.evaluate(() => {
    const root = document.getElementById('root');
    return !root || root.innerText.trim().length === 0 || root.getBoundingClientRect().height < 50;
  });
}

async function capture(page, dir, name) {
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(800);
  const leaks = await page.evaluate(() => window.__leaks());
  if (leaks.length) throw new Error(`${name} 畫面有未模糊的帳號文字`);
  await page.screenshot({ path: `${dir}/${name}.png` });
}

function contextOptions(engine, mobile) {
  if (!mobile) return { viewport: DESKTOP, locale: 'zh-TW' };
  const base = { viewport: MOBILE, locale: 'zh-TW', hasTouch: true, deviceScaleFactor: 2 };
  return engine === 'firefox' ? base : { ...base, isMobile: true };
}

async function loginAndEnter(context, account, dir, suffix, player, issues) {
  const lobby = await context.newPage();
  watch(lobby, `${player}-portal`, issues);
  await lobby.goto(`${LOBBY}/login.html`);
  const form = lobby.locator('#form-login');
  await form.locator('input[name=email]').fill(account.email);
  await form.locator('input[name=password]').fill(account.password);
  await form.locator('button[type=submit]').click();
  await lobby.waitForURL((url) => !LOGIN_PAGE.test(url.pathname));
  if (new URL(lobby.url()).pathname !== '/') await lobby.goto(`${LOBBY}/`);
  const play = lobby.locator('a.btn-play[data-game="auto-chess"]').first();
  await expect(play).toBeVisible({ timeout: 20000 });
  await play.scrollIntoViewIfNeeded();
  await lobby.waitForTimeout(500);
  const leaks = await lobby.evaluate(() => window.__leaks());
  if (leaks.length) throw new Error(`portal-${suffix} 畫面有未模糊的帳號文字`);
  await lobby.screenshot({ path: `${dir}/portal-${suffix}.png` });
  const [game] = await Promise.all([context.waitForEvent('page'), play.click()]);
  watch(game, player, issues);
  await game.waitForLoadState('domcontentloaded');
  if (!game.url().startsWith(GAME_ORIGIN)) throw new Error(`大廳卡片開到非預期網址：${game.url()}`);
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

async function playMatch(browser, engine, dir, issues) {
  const result = { engine, white: {}, overflowB: {}, rounds: 0 };
  const ctxA = await browser.newContext(contextOptions(engine, false));
  const ctxB = await browser.newContext(contextOptions(engine, true));
  try {
    for (const ctx of [ctxA, ctxB]) await ctx.addInitScript(maskSetup, SECRETS);
    const a = await loginAndEnter(ctxA, accounts.a, dir, '1440', 'A', issues);
    result.buildCommit = await a.evaluate(() => document.querySelector('meta[name="build-commit"]')?.content ?? null);
    result.white.lobbyA = await whiteScreen(a);
    await capture(a, dir, 'lobby-1440');
    await a.getByRole('button', { name: '創建新遊戲' }).click();
    await a.getByText('戰士', { exact: true }).first().click();
    await a.getByRole('button', { name: '創建新遊戲' }).click();
    await a.waitForURL(/#\/game\/[^/]+$/);
    const gameId = decodeURIComponent(a.url().split('#/game/')[1]);

    const b = await loginAndEnter(ctxB, accounts.b, dir, '390', 'B', issues);
    result.white.lobbyB = await whiteScreen(b);
    result.overflowB.lobby = await overflow(b);
    await capture(b, dir, 'lobby-390');
    await b.locator('#gameId').fill(gameId);
    await b.getByRole('button', { name: '加入遊戲' }).click();
    await b.getByText('法師', { exact: true }).first().click();
    await b.getByRole('button', { name: '加入遊戲' }).click();
    await b.waitForURL(new RegExp(`#/game/${gameId}$`));

    for (const [index, round] of ROUNDS.entries()) {
      await playCards(a, round.a);
      await playCards(b, round.b);
      if (index === 2) {
        result.white.gameA = await whiteScreen(a);
        result.white.gameB = await whiteScreen(b);
        await capture(a, dir, 'game-1440');
        result.overflowB.game = await overflow(b);
        result.confirmBarCoversCards = await confirmBarCoversCards(b);
        await capture(b, dir, 'game-390');
      }
      await expect(a.getByText('雙方已確認，可以執行回合')).toBeVisible({ timeout: 20000 });
      await a.getByRole('button', { name: '執行回合' }).click();
      result.rounds = index + 1;
      if (index < ROUNDS.length - 1) {
        await expect(a.getByText(/已選擇卡牌 \(0\/3\)/)).toBeVisible({ timeout: 30000 });
        await expect(b.getByText(/已選擇卡牌 \(0\/3\)/)).toBeVisible({ timeout: 30000 });
      }
    }
    await expect(a.getByText('勝利！')).toBeVisible({ timeout: 30000 });
    await expect(b.getByText('失敗！')).toBeVisible({ timeout: 30000 });
    result.resultA = '勝利！';
    result.resultB = '失敗！';
    result.white.resultA = await whiteScreen(a);
    result.white.resultB = await whiteScreen(b);
    result.overflowB.result = await overflow(b);
    await capture(a, dir, 'result-1440');
    await capture(b, dir, 'result-390');
    const bad = [...Object.entries(result.white).filter(([, v]) => v).map(([k]) => `白畫面 ${k}`),
      ...Object.entries(result.overflowB).filter(([, v]) => v).map(([k]) => `390 水平溢出 ${k}`),
      ...(result.confirmBarCoversCards ? ['390 已確認列蓋住卡牌'] : [])];
    if (bad.length) throw new Error(bad.join('、'));
    result.passed = true;
  } catch (error) {
    result.passed = false;
    result.error = scrub(error.message);
  } finally {
    await ctxA.close();
    await ctxB.close();
  }
  return result;
}

mkdirSync(args.out, { recursive: true });
const report = { startedAt: new Date().toISOString(), lobby: LOBBY, game: GAME_ORIGIN, engines: [] };
for (const engine of args.engines.split(',')) {
  const dir = `${args.out}/${engine}`;
  mkdirSync(dir, { recursive: true });
  const issues = { console: [], pageerror: [], requestfailed: [], http: [] };
  const browser = await ENGINES[engine].launch();
  let result;
  try {
    result = await playMatch(browser, engine, dir, issues);
    result.version = browser.version();
  } finally {
    await browser.close();
  }
  report.engines.push({ ...result, issues });
  console.log(`${engine}: ${result.passed ? 'PASS' : `FAIL ${result.error}`}，回合 ${result.rounds}，console error ${issues.console.length}，pageerror ${issues.pageerror.length}，失敗請求 ${issues.requestfailed.length + issues.http.length}`);
}
report.finishedAt = new Date().toISOString();
writeFileSync(`${args.out}/report.json`, `${JSON.stringify(report, null, 2)}\n`);
if (report.engines.some((e) => !e.passed)) process.exitCode = 1;
