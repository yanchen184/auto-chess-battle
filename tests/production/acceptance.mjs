/**
 * 正式環境驗收：從 game.yanchen.app 註冊兩個大廳帳號，在 autochess.yanchen.app 同局打完一場，再登出。
 * 阿明用 1440×900 桌機視窗，小花用 390×844 手機視窗。截圖與 acceptance.json 寫到 --out。
 *
 *   node tests/production/acceptance.mjs --out docs/screenshots/production
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { chromium, expect } from '@playwright/test';

const { values: args } = parseArgs({ options: { out: { type: 'string' }, headed: { type: 'boolean' } } });
if (!args.out) {
  console.error('用法：node tests/production/acceptance.mjs --out <截圖目錄>');
  process.exit(2);
}

const LOBBY = 'https://game.yanchen.app';
const GAME = 'https://autochess.yanchen.app';
const SDK = `${LOBBY}/sdk/yc-game-auth.js`;
const OUT = args.out;
const RUN = Date.now().toString(36);
const PASSWORD = `auto-chess-${RUN}`;
const DESKTOP = { width: 1440, height: 900 };
const MOBILE = { width: 390, height: 844 };
const LOGIN_PAGE = /\/login(\.html)?(\?|$)/;

/** 固定出牌：戰士三回合內擊倒法師（與 server/test/game.test.js 的完整對局相同） */
const ROUNDS = [
  { ming: ['前進1格'], hua: ['前進1格'] },
  { ming: ['前進1格', '猛擊'], hua: ['火球術'] },
  { ming: ['猛擊'], hua: ['火球術'] },
];

const evidence = { run: RUN, lobby: LOBBY, game: GAME, startedAt: new Date().toISOString(), accounts: {}, checks: {} };
const errors = [];
mkdirSync(OUT, { recursive: true });

async function shot(page, name) {
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${OUT}/${name}.png` });
}

async function newPlayer(browser, viewport, mobile) {
  const context = await browser.newContext({ viewport, locale: 'zh-TW', ...(mobile ? { isMobile: true, hasTouch: true } : {}) });
  const page = await context.newPage();
  page.on('pageerror', (error) => errors.push(error.message));
  return page;
}

async function register(page, user) {
  await expect(page).toHaveURL(LOGIN_PAGE);
  await page.locator('#tab-register').click();
  const form = page.locator('#form-register');
  await form.locator('input[name=name]').fill(user.name);
  await form.locator('input[name=email]').fill(user.email);
  await form.locator('input[name=password]').fill(PASSWORD);
  await form.locator('button[type=submit]').click();
  await page.waitForURL((url) => !LOGIN_PAGE.test(url.pathname + url.search));
}

const panel = (page) => page.getByTestId('lobby-account-panel');

async function expectSignedIn(page, user) {
  await expect(panel(page)).toHaveAttribute('data-status', 'signed-in', { timeout: 20000 });
  await expect(page.getByTestId('lobby-player-name')).toHaveText(user.name);
}

/** 在遊戲頁內以大廳 SDK 取票證，再呼叫自走棋 API */
const gameApi = (page, path) => page.evaluate(async ([p, sdkUrl]) => {
  const { ticket } = await (await import(sdkUrl)).ticket('auto-chess');
  const response = await fetch(p, { headers: { authorization: `Bearer ${ticket}` } });
  return { status: response.status, body: await response.json() };
}, [path, SDK]);

const lobbySession = (page) => page.evaluate(async (origin) => {
  const response = await fetch(`${origin}/api/session`, { credentials: 'include' });
  return response.json();
}, LOBBY);

/** 同一張票證用兩次：第一次 200，第二次 401 */
const replay = (page) => page.evaluate(async (sdkUrl) => {
  const { ticket } = await (await import(sdkUrl)).ticket('auto-chess');
  const call = async () => {
    const response = await fetch('/api/me/games', { headers: { authorization: `Bearer ${ticket}` } });
    return { status: response.status, body: await response.json() };
  };
  const first = await call();
  const second = await call();
  return { first: first.status, second: second.status, error: second.body.error };
}, SDK);

async function playCards(page, names) {
  await expect(page.getByText(/已選擇卡牌 \(0\/3\)/)).toBeVisible({ timeout: 30000 });
  const hand = page.getByText('可用卡牌', { exact: true }).locator('..');
  for (const name of names) await hand.getByText(name, { exact: true }).first().click();
  await expect(page.getByText(`已選擇卡牌 (${names.length}/3)`)).toBeVisible();
  await page.getByRole('button', { name: '確認選擇' }).click();
  await expect(page.getByRole('button', { name: '已確認' })).toBeVisible({ timeout: 20000 });
}

async function run(browser) {
  const ming = { name: '驗收阿明', email: `ming-${RUN}@example.test` };
  const hua = { name: '驗收小花', email: `hua-${RUN}@example.test` };
  evidence.accounts = { ming, hua };

  // 1. 阿明（桌機）從大廳首頁登入
  const a = await newPlayer(browser, DESKTOP);
  await a.goto(`${LOBBY}/`);
  await shot(a, 'p01-lobby-home-1440');
  await a.goto(`${LOBBY}/login.html`);
  await register(a, ming);
  const mingSession = await lobbySession(a);
  expect(mingSession.user.name).toBe(ming.name);
  await a.goto(`${LOBBY}/`);
  await shot(a, 'p02-lobby-signed-in-1440');

  // 2. 進入自走棋，直接是大廳身分；選戰士建立對局
  await a.goto(`${GAME}/`);
  await expectSignedIn(a, ming);
  await shot(a, 'p03-game-signed-in-1440');
  await a.getByRole('button', { name: '創建新遊戲' }).click();
  await a.getByText('戰士', { exact: true }).first().click();
  await a.getByRole('button', { name: '創建新遊戲' }).click();
  await a.waitForURL(/#\/game\/[^/]+$/);
  const gameId = decodeURIComponent(a.url().split('#/game/')[1]);
  evidence.gameId = gameId;
  await expect(a.getByText('等待對手加入...')).toBeVisible();
  await shot(a, 'p04-waiting-1440');

  // 3. 小花（手機）在遊戲按登入 → 大廳登入頁註冊 → 導回遊戲 → 選法師加入
  const b = await newPlayer(browser, MOBILE, true);
  await b.goto(`${GAME}/`);
  await expect(panel(b)).toHaveAttribute('data-status', 'signed-out', { timeout: 20000 });
  await shot(b, 'p05-game-signed-out-390');
  await b.getByTestId('lobby-login-button').click();
  await expect(b).toHaveURL(new RegExp(`^${LOBBY}/login`));
  await shot(b, 'p06-lobby-login-390');
  await register(b, hua);
  await expect(b).toHaveURL(new RegExp(`^${GAME}/`));
  await expectSignedIn(b, hua);
  const huaSession = await lobbySession(b);
  await shot(b, 'p07-game-signed-in-390');
  await b.locator('#gameId').fill(gameId);
  await b.getByRole('button', { name: '加入遊戲' }).click();
  await b.getByText('法師', { exact: true }).first().click();
  await b.getByRole('button', { name: '加入遊戲' }).click();
  await b.waitForURL(new RegExp(`#/game/${gameId}$`));
  await expect(a.getByText('請選擇卡牌並確認')).toBeVisible({ timeout: 20000 });
  await expect(b.getByText('請選擇卡牌並確認')).toBeVisible({ timeout: 20000 });
  await shot(a, 'p08-table-1440');
  await shot(b, 'p09-table-390');

  // 4. 三回合打完
  evidence.checks.rounds = [];
  for (const [index, round] of ROUNDS.entries()) {
    await playCards(a, round.ming);
    await playCards(b, round.hua);
    await expect(a.getByText('雙方已確認，可以執行回合')).toBeVisible({ timeout: 20000 });
    if (index === 0) {
      await shot(a, 'p10-both-confirmed-1440');
      await shot(b, 'p11-both-confirmed-390');
    }
    await a.getByRole('button', { name: '執行回合' }).click();
    if (index < ROUNDS.length - 1) {
      await expect(a.getByText(/已選擇卡牌 \(0\/3\)/)).toBeVisible({ timeout: 30000 });
      await expect(b.getByText(/已選擇卡牌 \(0\/3\)/)).toBeVisible({ timeout: 30000 });
    }
    evidence.checks.rounds.push({ round: index + 1, ming: round.ming, hua: round.hua });
  }
  await expect(a.getByText('勝利！')).toBeVisible({ timeout: 30000 });
  await expect(b.getByText('失敗！')).toBeVisible({ timeout: 30000 });
  await shot(a, 'p12-finished-win-1440');
  await shot(b, 'p13-finished-lose-390');

  // 5. 伺服器紀錄：對局玩家 ID 等於大廳 users.id；票證只能用一次
  const minePath = '/api/me/games';
  const mine = await gameApi(a, minePath);
  const record = mine.body.games.find((g) => g.id === gameId);
  expect(record).toMatchObject({
    status: 'finished', winner: mingSession.user.id,
    creatorId: mingSession.user.id, creatorName: ming.name, creatorCharacter: 'warrior',
    opponentId: huaSession.user.id, opponentName: hua.name, opponentCharacter: 'mage',
  });
  const stats = await gameApi(a, '/api/stats');
  const ticketReplay = await replay(a);
  expect(ticketReplay).toMatchObject({ first: 200, second: 401, error: '票證已使用過' });
  evidence.checks.server = {
    lobbyUsers: { ming: mingSession.user, hua: huaSession.user },
    record,
    statsStatus: stats.status,
    ticketReplay,
  };

  // 6. 紀錄頁
  await a.getByRole('button', { name: '返回首頁' }).click();
  await a.goto(`${GAME}/#/admin`);
  await expect(a.getByText(`${gameId.slice(0, 8)}...`)).toBeVisible({ timeout: 20000 });
  await shot(a, 'p14-records-1440');
  await b.setViewportSize(MOBILE);
  await b.goto(`${GAME}/#/admin`);
  await expect(b.getByText(`${gameId.slice(0, 8)}...`)).toBeVisible({ timeout: 20000 });
  await shot(b, 'p15-records-390');

  // 7. 登出：遊戲與大廳 session 一起清掉，重新整理仍是登出
  for (const [page, name] of [[a, 'p16-logout-1440'], [b, 'p17-logout-390']]) {
    await page.goto(`${GAME}/`);
    await page.getByTestId('lobby-logout-button').click();
    await expect(panel(page)).toHaveAttribute('data-status', 'signed-out', { timeout: 20000 });
    await page.reload();
    await expect(panel(page)).toHaveAttribute('data-status', 'signed-out', { timeout: 20000 });
    expect((await lobbySession(page)).user).toBeNull();
    await shot(page, name);
  }
  await a.goto(`${LOBBY}/`);
  await shot(a, 'p18-lobby-after-logout-1440');
  evidence.checks.logout = { ming: (await lobbySession(a)).user, hua: (await lobbySession(b)).user };

  // 8. API 回應截圖（正式環境的 Durable Object 儲存不能直接查詢，改附伺服器回應）
  const view = await browser.newPage({ viewport: { width: 1400, height: 400 } });
  const esc = (s) => s.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]);
  const block = (title, value) => `<section><h2>${esc(title)}</h2><pre>${esc(JSON.stringify(value, null, 2))}</pre></section>`;
  await view.setContent(`<!doctype html><meta charset="utf-8"><style>
body{font:14px/1.5 system-ui,"Microsoft JhengHei",sans-serif;background:#0f172a;color:#e2e8f0;margin:0;padding:28px}
h1{font-size:20px;margin:0 0 4px}h2{font-size:15px;margin:0 0 8px;color:#7dd3fc}p{color:#94a3b8;margin:0 0 20px}
section{background:#1e293b;border:1px solid #334155;border-radius:10px;padding:14px 16px;margin-bottom:16px}
pre{background:#020617;padding:10px 12px;border-radius:6px;margin:0;white-space:pre-wrap;font:13px/1.45 Consolas,monospace}</style>
<h1>正式環境伺服器回應（${esc(new Date().toISOString())}）</h1>
<p>大廳 GET ${LOBBY}/api/session 的 user.id 就是票證 sub；自走棋 GET ${GAME}${minePath}（Directory 的 games 表）記錄的玩家 ID 與它相同。</p>
${block(`大廳 /api/session（${ming.name}）`, mingSession.user)}
${block(`大廳 /api/session（${hua.name}）`, huaSession.user)}
${block(`自走棋 ${minePath}：對局 ${gameId}`, record)}
${block('同一張票證呼叫兩次', ticketReplay)}
${block('登出後大廳 /api/session 的 user', evidence.checks.logout)}`);
  await view.screenshot({ path: `${OUT}/p19-server-records.png`, fullPage: true });
  await view.close();
}

const browser = await chromium.launch({ channel: 'chrome', headless: !args.headed });
let failure = null;
try {
  await run(browser);
} catch (error) {
  failure = error;
  evidence.failure = String(error?.stack ?? error);
} finally {
  evidence.pageErrors = errors;
  evidence.finishedAt = new Date().toISOString();
  writeFileSync(`${OUT}/acceptance.json`, `${JSON.stringify(evidence, null, 2)}\n`);
  await browser.close();
}
if (failure || errors.length) {
  console.error(failure ?? errors);
  process.exit(1);
}
console.log(`通過：${OUT}/acceptance.json`);
