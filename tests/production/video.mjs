/**
 * 正式環境錄影：兩位玩家各自從 game.yanchen.app 大廳登入，點自走棋卡片進入 autochess.yanchen.app，
 * 同局打完 5 回合到結算。玩家 A 用 1280×800 桌機視窗（戰士），玩家 B 用 390×844 手機視窗（法師）。
 * 帳號暱稱與信箱在畫面上一律模糊；帳號檔只在執行時讀取，不寫進輸出。
 *
 *   node tests/production/video.mjs --accounts <帳號 JSON> --out <輸出目錄>
 *
 * 帳號 JSON 格式：{ "a": { "name", "email", "password" }, "b": { ... } }
 * 輸出：a-lobby.webm、a-game.webm、b-lobby.webm、b-game.webm 與 timeline.json（各段影片起點與事件時間，單位毫秒）。
 */
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { chromium, expect } from '@playwright/test';

const { values: args } = parseArgs({
  options: { accounts: { type: 'string' }, out: { type: 'string' }, headless: { type: 'boolean' } },
});
if (!args.accounts || !args.out) {
  console.error('用法：node tests/production/video.mjs --accounts <帳號 JSON> --out <輸出目錄>');
  process.exit(2);
}

const LOBBY = 'https://game.yanchen.app';
const GAME = 'https://autochess.yanchen.app';
const LOGIN_PAGE = /\/login(\.html)?$/;
const OUT = args.out;
const accounts = JSON.parse(readFileSync(args.accounts, 'utf8'));
const SECRETS = [accounts.a.name, accounts.a.email, accounts.b.name, accounts.b.email].filter(Boolean);

/** 5 回合劇本：戰士對法師，戰士剩 50 生命獲勝（前三回合取自 selfPlay 前瞻 bot seed 18） */
const ROUNDS = [
  { a: ['前進2格', '橫掃'], b: ['火球術', '冰霜新星', '閃電鏈'] },
  { a: ['前進1格', '橫掃', '猛擊'], b: ['前進1格', '隕石術'] },
  { a: ['左移1格', '直線斬擊', '猛擊'], b: ['前進1格', '隕石術'] },
  { a: ['後退1格', '猛擊'], b: ['右移1格', '冰霜新星'] },
  { a: ['猛擊', '橫掃'], b: ['隕石術'] },
];

const PACE = { cursor: 650, beforeClick: 250, afterClick: 700, read: 1600 };
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const T0 = Date.now();
const now = () => Date.now() - T0;
const timeline = { startedAt: new Date(T0).toISOString(), rounds: ROUNDS, segments: [], events: [], maskChecks: [] };
const errors = [];

const mark = (who, label) => timeline.events.push({ t: now(), who, label });

/** 在每個文件注入：帳號文字所在元素與帳密輸入框加模糊，並放一個紅點游標 */
function pageSetup(secrets) {
  const MASK = 'blur(8px)';
  const maskNode = (node) => {
    const el = node.nodeType === 3 ? node.parentElement : node;
    if (el && el.style.filter !== MASK) el.style.filter = MASK;
  };
  const scan = () => {
    const root = document.body;
    if (!root) return;
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      if (secrets.some((s) => n.nodeValue.includes(s))) maskNode(n);
    }
    root.querySelectorAll('[title],[value]').forEach((el) => {
      const text = `${el.getAttribute('title') || ''} ${el.getAttribute('value') || ''}`;
      if (secrets.some((s) => text.includes(s))) maskNode(el);
    });
  };
  const install = () => {
    const style = document.createElement('style');
    style.textContent = `
      input[type=email],input[name=email],input[type=password],input[name=password]{filter:${MASK}!important}
      #__rec_cursor{position:fixed;top:0;left:0;width:24px;height:24px;margin:-12px 0 0 -12px;border-radius:50%;
        background:rgba(255,64,96,.85);border:2px solid #fff;box-shadow:0 2px 10px rgba(0,0,0,.45);
        z-index:2147483647;pointer-events:none;transform:translate(-60px,-60px);transition:transform var(--d,600ms) cubic-bezier(.25,.8,.3,1)}
      #__rec_ripple{position:fixed;top:0;left:0;width:24px;height:24px;margin:-12px 0 0 -12px;border-radius:50%;
        border:3px solid rgba(255,64,96,.9);z-index:2147483646;pointer-events:none;opacity:0}
      @keyframes __rec_ping{0%{transform:var(--p) scale(1);opacity:.9}100%{transform:var(--p) scale(3.2);opacity:0}}`;
    document.head.appendChild(style);
    const dot = document.createElement('div');
    dot.id = '__rec_cursor';
    const ripple = document.createElement('div');
    ripple.id = '__rec_ripple';
    document.body.append(dot, ripple);
    window.__rec = {
      move(x, y, d) {
        dot.style.setProperty('--d', `${d}ms`);
        dot.style.transform = `translate(${x}px,${y}px)`;
      },
      click(x, y) {
        ripple.style.setProperty('--p', `translate(${x}px,${y}px)`);
        ripple.style.animation = 'none';
        void ripple.offsetWidth;
        ripple.style.animation = '__rec_ping 600ms ease-out forwards';
      },
      leaks() {
        scan();
        const found = [];
        const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
        for (let n = walker.nextNode(); n; n = walker.nextNode()) {
          if (!secrets.some((s) => n.nodeValue.includes(s))) continue;
          const el = n.parentElement;
          const box = el.getBoundingClientRect();
          if (box.width === 0 || box.height === 0) continue;
          let blurred = false;
          for (let p = el; p; p = p.parentElement) if (getComputedStyle(p).filter.includes('blur')) blurred = true;
          if (!blurred) found.push(el.tagName);
        }
        return found;
      },
    };
    scan();
    new MutationObserver(scan).observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['title', 'value'] });
  };
  if (document.body) install();
  else document.addEventListener('DOMContentLoaded', install);
}

async function newPlayer(browser, who, mobile) {
  const viewport = mobile ? { width: 390, height: 844 } : { width: 1280, height: 800 };
  const videoSize = viewport;
  const context = await browser.newContext({
    viewport, locale: 'zh-TW', recordVideo: { dir: OUT, size: videoSize },
    ...(mobile ? { isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : {}),
  });
  await context.addInitScript(pageSetup, SECRETS);
  context.on('page', (page) => {
    page.on('pageerror', (error) => errors.push(`${who}: ${error.message}`));
    const role = timeline.segments.some((s) => s.who === who) ? 'game' : 'lobby';
    timeline.segments.push({ who, role, start: now(), page });
  });
  return context;
}

/** 游標移到元素中心、波紋、再真的點下去 */
async function act(page, locator) {
  await locator.scrollIntoViewIfNeeded();
  const box = await locator.boundingBox();
  const x = Math.round(box.x + box.width / 2);
  const y = Math.round(box.y + box.height / 2);
  await page.evaluate(([px, py, d]) => window.__rec?.move(px, py, d), [x, y, PACE.cursor]);
  await sleep(PACE.cursor + PACE.beforeClick);
  await page.evaluate(([px, py]) => window.__rec?.click(px, py), [x, y]);
  await locator.click();
  await sleep(PACE.afterClick);
}

async function checkMask(page, who, at) {
  const leaks = await page.evaluate(() => window.__rec?.leaks() ?? ['NO_SETUP']);
  timeline.maskChecks.push({ who, at, leaks: leaks.length });
  if (leaks.length) throw new Error(`${who} 在「${at}」有未模糊的帳號文字`);
}

async function loginAndEnter(context, who, account) {
  const lobby = await context.newPage();
  await lobby.goto(`${LOBBY}/login.html`);
  const form = lobby.locator('#form-login');
  await expect(form).toBeVisible();
  mark(who, '大廳登入頁');
  await sleep(PACE.read);
  await act(lobby, form.locator('input[name=email]'));
  await form.locator('input[name=email]').pressSequentially(account.email, { delay: 25 });
  await act(lobby, form.locator('input[name=password]'));
  await form.locator('input[name=password]').pressSequentially(account.password, { delay: 25 });
  await act(lobby, form.locator('button[type=submit]'));
  await lobby.waitForURL((url) => !LOGIN_PAGE.test(url.pathname));
  if (new URL(lobby.url()).pathname !== '/') await lobby.goto(`${LOBBY}/`);
  const play = lobby.locator('a.btn-play[data-game="auto-chess"]').first();
  await expect(play).toBeVisible({ timeout: 20000 });
  mark(who, '大廳登入完成');
  await checkMask(lobby, who, '大廳首頁');
  await sleep(PACE.read);
  const [game] = await Promise.all([context.waitForEvent('page'), act(lobby, play)]);
  await game.waitForLoadState('domcontentloaded');
  await expect(game.getByTestId('lobby-account-panel')).toHaveAttribute('data-status', 'signed-in', { timeout: 20000 });
  mark(who, '進入自走棋，已是大廳身分');
  await checkMask(game, who, '自走棋首頁');
  await sleep(PACE.read);
  return game;
}

async function playCards(page, who, names) {
  await expect(page.getByText(/已選擇卡牌 \(0\/3\)/)).toBeVisible({ timeout: 30000 });
  const hand = page.getByText('可用卡牌', { exact: true }).locator('..');
  for (const name of names) await act(page, hand.getByText(name, { exact: true }).first());
  await expect(page.getByText(`已選擇卡牌 (${names.length}/3)`)).toBeVisible();
  await act(page, page.getByRole('button', { name: '確認選擇' }));
  await expect(page.getByRole('button', { name: '已確認' })).toBeVisible({ timeout: 20000 });
  mark(who, `確認出牌：${names.join('＋')}`);
}

async function run(browser) {
  const ctxA = await newPlayer(browser, 'a', false);
  const a = await loginAndEnter(ctxA, 'a', accounts.a);
  await act(a, a.getByRole('button', { name: '創建新遊戲' }));
  await act(a, a.getByText('戰士', { exact: true }).first());
  await act(a, a.getByRole('button', { name: '創建新遊戲' }));
  await a.waitForURL(/#\/game\/[^/]+$/);
  const gameId = decodeURIComponent(a.url().split('#/game/')[1]);
  await expect(a.getByText('等待對手加入...')).toBeVisible();
  mark('a', '選戰士建立對局，等待對手');
  await sleep(PACE.read);

  const ctxB = await newPlayer(browser, 'b', true);
  const b = await loginAndEnter(ctxB, 'b', accounts.b);
  await act(b, b.locator('#gameId'));
  await b.locator('#gameId').pressSequentially(gameId, { delay: 20 });
  await act(b, b.getByRole('button', { name: '加入遊戲' }));
  await act(b, b.getByText('法師', { exact: true }).first());
  await act(b, b.getByRole('button', { name: '加入遊戲' }));
  await b.waitForURL(new RegExp(`#/game/${gameId}$`));
  await expect(a.getByText('請選擇卡牌並確認')).toBeVisible({ timeout: 20000 });
  await expect(b.getByText('請選擇卡牌並確認')).toBeVisible({ timeout: 20000 });
  mark('both', '法師加入，雙方入座');
  await checkMask(a, 'a', '對局開始');
  await checkMask(b, 'b', '對局開始');
  await sleep(PACE.read);

  for (const [index, round] of ROUNDS.entries()) {
    mark('both', `第 ${index + 1} 回合開始`);
    await playCards(a, 'a', round.a);
    await playCards(b, 'b', round.b);
    await expect(a.getByText('雙方已確認，可以執行回合')).toBeVisible({ timeout: 20000 });
    await act(a, a.getByRole('button', { name: '執行回合' }));
    mark('both', `第 ${index + 1} 回合結算`);
    if (index < ROUNDS.length - 1) {
      await expect(a.getByText(/已選擇卡牌 \(0\/3\)/)).toBeVisible({ timeout: 30000 });
      await expect(b.getByText(/已選擇卡牌 \(0\/3\)/)).toBeVisible({ timeout: 30000 });
      await sleep(PACE.read);
    }
  }
  await expect(a.getByText('勝利！')).toBeVisible({ timeout: 30000 });
  await expect(b.getByText('失敗！')).toBeVisible({ timeout: 30000 });
  mark('both', '結算：戰士勝利、法師失敗');
  await checkMask(a, 'a', '結算');
  await checkMask(b, 'b', '結算');
  await sleep(4000);
  timeline.gameId = gameId;
  timeline.end = now();
  for (const ctx of [ctxA, ctxB]) await ctx.close();
}

mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome', headless: !!args.headless });
let failure = null;
try {
  await run(browser);
} catch (error) {
  failure = error;
  timeline.failure = String(error?.stack ?? error);
} finally {
  await browser.close();
  for (const segment of timeline.segments) {
    const { page, who, role } = segment;
    delete segment.page;
    try {
      const file = `${who}-${role}.webm`;
      renameSync(await page.video().path(), `${OUT}/${file}`);
      segment.file = file;
    } catch (error) {
      segment.videoError = String(error);
    }
  }
  timeline.pageErrors = errors;
  writeFileSync(`${OUT}/timeline.json`, `${JSON.stringify(timeline, null, 2)}\n`);
}
if (failure || errors.length) {
  console.error(failure ?? errors);
  process.exit(1);
}
console.log(`錄影完成：${OUT}/timeline.json`);
