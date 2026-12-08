/**
 * 大廳帳號端對端實測：大廳（game-lobby Worker 或 fakeLobby.mjs，見 lobbyTarget.mjs）＋自走棋 Worker（wrangler dev）＋真實畫面。
 * 阿明用 1440×900 桌機視窗，小花用 390×844 手機視窗。截圖與 roundtrip.json 寫到 SCREENSHOT_DIR。
 */
import { randomUUID } from 'node:crypto';
import { mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { deserialize } from 'node:v8';
import { expect, test } from '@playwright/test';
import {
  FAKE_LOBBY_DB, GAME_ORIGIN, GAME_STATE_DIR, LOBBY_KIND, LOBBY_ORIGIN, LOBBY_WORKER_DIR, SCREENSHOT_DIR, WORKER_STATE_DIR,
} from './lobbyTarget.mjs';

const LOBBY = LOBBY_ORIGIN;
const GAME = GAME_ORIGIN;
const TICKET_URL = `${LOBBY}/api/ticket?aud=auto-chess`;
const OUT = SCREENSHOT_DIR;
const RUN = Date.now().toString(36);
const PASSWORD = process.env.LOBBY_TEST_PASSWORD ?? `Test-${randomUUID()}`;
const LOCAL = /^(https?|wss?):\/\/(127\.0\.0\.1|localhost)[:/]/;

/** 固定出牌：戰士阿明五回合內擊倒法師小花（與 server/test/game.test.js 的完整對局相同） */
const ROUNDS = [
  { ming: ['前進1格'], hua: ['前進1格'] },
  { ming: ['前進1格', '猛擊'], hua: ['火球術'] },
  { ming: ['猛擊'], hua: ['火球術'] },
  { ming: ['猛擊'], hua: ['火球術'] },
  { ming: ['猛擊'], hua: ['火球術'] },
];

const account = (name, tag) => ({ name, email: `${tag}-${RUN}@example.test` });
const MOBILE = { width: 390, height: 844 };
const evidence = { run: RUN, lobby: { origin: LOBBY, kind: LOBBY_KIND, workerDir: LOBBY_WORKER_DIR || null }, accounts: {}, checks: {} };

mkdirSync(OUT, { recursive: true });

/** wrangler dev 把 Durable Object 存成 <state>/v3/do/<script>-<class>/<id>.sqlite */
function doFiles(state, name) {
  const dir = `${state}/v3/do/${name}`;
  return readdirSync(dir).filter((f) => f.endsWith('.sqlite') && f !== 'metadata.sqlite').map((f) => `${dir}/${f}`);
}

function readDb(file, sql, ...params) {
  const db = new DatabaseSync(file, { readOnly: true });
  try {
    return db.prepare(sql).all(...params);
  } finally {
    db.close();
  }
}

async function shot(page, name) {
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${OUT}/${name}.png` });
}

async function newPlayer(browser, errors, viewport) {
  const context = await browser.newContext(viewport ? { viewport, isMobile: true, hasTouch: true } : {});
  await context.route((url) => !LOCAL.test(url.href), (route) => route.abort());
  await context.routeWebSocket((url) => !LOCAL.test(url.href), (ws) => ws.close());
  const page = await context.newPage();
  page.on('pageerror', (error) => errors.push(error.message));
  return page;
}

/** 大廳登入頁註冊；註冊後離開登入頁（導回網址依大廳設定） */
const LOGIN_PAGE = /\/login(\.html)?(\?|$)/;

async function registerOnLobby(page, user, shotName) {
  await expect(page).toHaveURL(LOGIN_PAGE);
  await page.locator('#tab-register').click();
  const form = page.locator('#form-register');
  await form.locator('input[name=name]').fill(user.name);
  await form.locator('input[name=email]').fill(user.email);
  await form.locator('input[name=password]').fill(PASSWORD);
  if (shotName) await shot(page, shotName);
  await form.locator('button[type=submit]').click();
  await page.waitForURL((url) => !url.pathname.startsWith('/login'));
}

async function loginOnLobby(page, user) {
  await expect(page).toHaveURL(LOGIN_PAGE);
  const form = page.locator('#form-login');
  await form.locator('input[name=email]').fill(user.email);
  await form.locator('input[name=password]').fill(PASSWORD);
  await form.locator('button[type=submit]').click();
  await page.waitForURL((url) => !url.pathname.startsWith('/login'));
}

const panel = (page) => page.getByTestId('lobby-account-panel');

async function expectSignedIn(page, user) {
  await expect(panel(page)).toHaveAttribute('data-status', 'signed-in');
  await expect(page.getByTestId('lobby-player-name')).toHaveText(user.name);
}

const lobbyGet = (page, url) => page.evaluate(async (u) => {
  const response = await fetch(u, { credentials: 'include' });
  return { status: response.status, body: await response.json() };
}, url);

const freshTicket = async (page, aud = 'auto-chess') => {
  const { status, body } = await lobbyGet(page, `${LOBBY}/api/ticket?aud=${aud}`);
  expect(status).toBe(200);
  return body.ticket;
};

async function api(path, { ticket, method = 'GET', body } = {}) {
  const response = await fetch(`${GAME}${path}`, {
    method,
    headers: { ...(ticket ? { authorization: `Bearer ${ticket}` } : {}), ...(body ? { 'content-type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: response.status, body: await response.json().catch(() => null) };
}

/** 以票證開對局 WebSocket，回傳伺服器第一個回覆（state 或 auth-failed）與關閉碼 */
function socketReply(gameId, ticket) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`${GAME.replace('http', 'ws')}/api/games/${gameId}/socket`);
    let first = null;
    const timer = setTimeout(() => reject(new Error('socket timeout')), 15000);
    ws.onopen = () => ws.send(JSON.stringify({ type: 'auth', ticket }));
    ws.onmessage = (event) => {
      const message = JSON.parse(event.data);
      if (message.type === 'welcome') return;
      first ??= message;
      if (message.type === 'state') {
        clearTimeout(timer);
        ws.close();
        resolve({ first, code: null });
      }
    };
    ws.onclose = (event) => {
      clearTimeout(timer);
      resolve({ first, code: event.code });
    };
  });
}

const decode = (part) => JSON.parse(Buffer.from(part, 'base64url').toString('utf8'));
const encode = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');

const esc = (v) => (v !== null && typeof v === 'object' ? JSON.stringify(v) : String(v ?? 'NULL'))
  .replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]);

function section(query, rows) {
  const cols = [...new Set(rows.flatMap((r) => Object.keys(r)))];
  const body = rows.length
    ? `<table><tr>${cols.map((c) => `<th>${esc(c)}</th>`).join('')}</tr>${rows.map((r) => `<tr>${cols.map((c) => `<td>${esc(r[c])}</td>`).join('')}</tr>`).join('')}</table>`
    : '';
  return `<section><pre>${esc(query)}</pre>${body}<p class="count">${rows.length} 列</p></section>`;
}

/** 把查詢與查出的列排成頁面截圖 */
async function dbShot(browser, name, title, note, sections) {
  const html = `<!doctype html><meta charset="utf-8"><style>
body{font:14px/1.5 system-ui,"Microsoft JhengHei",sans-serif;background:#0f172a;color:#e2e8f0;margin:0;padding:28px}
h1{font-size:20px;margin:0 0 4px}p.note{color:#94a3b8;margin:0 0 20px}
section{background:#1e293b;border:1px solid #334155;border-radius:10px;padding:14px 16px;margin-bottom:16px}
pre{background:#020617;color:#7dd3fc;padding:10px 12px;border-radius:6px;margin:0 0 10px;white-space:pre-wrap;font:13px/1.45 Consolas,monospace}
table{border-collapse:collapse;width:100%}th,td{border:1px solid #334155;padding:6px 8px;text-align:left;font:13px Consolas,"Microsoft JhengHei",monospace;word-break:break-all}
th{background:#334155}.count{color:#94a3b8;margin:8px 0 0;font-size:12px}</style>
<h1>${esc(title)}</h1><p class="note">${esc(note)}</p>${sections.join('')}`;
  const page = await browser.newPage({ viewport: { width: 1400, height: 400 } });
  await page.setContent(html);
  await page.screenshot({ path: `${OUT}/${name}.png`, fullPage: true });
  await page.close();
}

/** 依序點選手牌（點選順序就是出牌順序）並確認 */
async function playCards(page, names) {
  await expect(page.getByText(/已選擇卡牌 \(0\/3\)/)).toBeVisible();
  const hand = page.getByText('可用卡牌', { exact: true }).locator('..');
  for (const name of names) await hand.getByText(name, { exact: true }).first().click();
  await expect(page.getByText(`已選擇卡牌 (${names.length}/3)`)).toBeVisible();
  await page.getByRole('button', { name: '確認選擇' }).click();
  await expect(page.getByRole('button', { name: '已確認' })).toBeVisible();
}

test('大廳帳號登入、對局伺服器驗票、完整對局、錯票與登出', async ({ browser }) => {
  const errors = [];
  const ming = account('大廳阿明', 'ming');
  const hua = account('大廳小花', 'hua');
  const mallory = account('大廳試錯', 'mallory');
  evidence.accounts = { ming, hua, mallory };

  // 1. 阿明（桌機）：未登入只能前往大廳 → 註冊 → 回遊戲直接是大廳身分
  const a = await newPlayer(browser, errors);
  await a.goto('/');
  await expect(panel(a)).toHaveAttribute('data-status', 'signed-out');
  await expect(a.getByRole('button', { name: '創建新遊戲' })).toBeDisabled();
  await shot(a, '01-home-signed-out-1440');
  await a.getByTestId('lobby-login-button').click();
  await registerOnLobby(a, ming, '02-lobby-register-1440');
  await a.goto(`${GAME}/`);
  await expectSignedIn(a, ming);
  await shot(a, '03-home-signed-in-1440');

  // 2. 阿明選戰士建立對戰
  await a.getByRole('button', { name: '創建新遊戲' }).click();
  await expect(a.getByTestId('playing-as')).toContainText(ming.name);
  await a.getByText('戰士', { exact: true }).first().click();
  await a.getByRole('button', { name: '創建新遊戲' }).click();
  await a.waitForURL(/#\/game\/[^/]+$/);
  const gameId = decodeURIComponent(a.url().split('#/game/')[1]);
  evidence.gameId = gameId;
  await expect(a.getByText('等待對手加入...')).toBeVisible();
  await shot(a, '04-waiting-opponent-1440');

  // 3. 小花（手機）登入大廳後選法師加入
  const b = await newPlayer(browser, errors, MOBILE);
  await b.goto(`${LOBBY}/login.html`);
  await registerOnLobby(b, hua);
  await b.goto(`${GAME}/`);
  await expectSignedIn(b, hua);
  await shot(b, '05-home-signed-in-390');
  await b.locator('#gameId').fill(gameId);
  await b.getByRole('button', { name: '加入遊戲' }).click();
  await b.getByText('法師', { exact: true }).first().click();
  await shot(b, '06-join-390');
  await b.getByRole('button', { name: '加入遊戲' }).click();
  await b.waitForURL(new RegExp(`#/game/${gameId}$`));
  await expect(a.getByText('請選擇卡牌並確認')).toBeVisible();
  await expect(b.getByText('請選擇卡牌並確認')).toBeVisible();
  await shot(a, '07-table-1440');
  await shot(b, '08-table-390');

  // 4. 不在這局的大廳帳號：連線驗票通過但拿不到對局；加入已滿的對局被拒；沒帶票證被拒
  const m = await newPlayer(browser, errors);
  await m.goto(`${LOBBY}/login.html`);
  await registerOnLobby(m, mallory);
  await m.goto(`${GAME}/`);
  await expectSignedIn(m, mallory);
  const outsiderSocket = await socketReply(gameId, await freshTicket(m));
  const outsiderJoin = await api(`/api/games/${gameId}/join`, { method: 'POST', ticket: await freshTicket(m), body: { character: 'rogue' } });
  const signedOut = await api('/api/games', { method: 'POST', body: { character: 'rogue' } });
  expect(outsiderSocket.first).toMatchObject({ type: 'auth-failed', status: 404 });
  expect(outsiderSocket.code).toBe(4401);
  expect(outsiderJoin.status).toBe(409);
  expect(signedOut.status).toBe(401);
  evidence.checks.outsider = { socket: outsiderSocket, join: outsiderJoin, createSignedOut: signedOut };

  // 5. 五回合用畫面打完；第一回合雙方確認後，用小花的票證看伺服器只回她自己的出牌
  evidence.checks.rounds = [];
  for (const [index, round] of ROUNDS.entries()) {
    await playCards(a, round.ming);
    await playCards(b, round.hua);
    await expect(a.getByText('雙方已確認，可以執行回合')).toBeVisible();
    if (index === 0) {
      await shot(a, '09-both-confirmed-1440');
      const view = await socketReply(gameId, await freshTicket(b));
      const players = Object.values(view.first.game.players);
      expect(view.first.ownSelection).toEqual({ round: 0, cards: ['move_forward_1'] });
      expect(players.every((p) => p.selectedCards === undefined)).toBe(true);
      evidence.checks.secrecy = { huaOwnSelection: view.first.ownSelection, playerFields: Object.keys(players[0]) };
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
  await shot(a, '10-finished-win-1440');
  await shot(b, '11-finished-lose-390');

  // 6. 錯票：別款遊戲的票、偽造簽章、亂碼、用過的票，伺服器一律 401
  const chess = await freshTicket(m, 'chess');
  const real = await freshTicket(m);
  const [header, payload, signature] = real.split('.');
  const claims = decode(payload);
  expect(decode(header).alg).toBe('ES256');
  expect(claims).toMatchObject({ iss: LOBBY, aud: 'auto-chess' });
  const forged = `${header}.${encode({ ...claims, name: '冒名者' })}.${signature}`;
  const firstUse = await api('/api/me/games', { ticket: real });
  const wrong = {
    otherGame: await api('/api/me/games', { ticket: chess }),
    forged: await api('/api/me/games', { ticket: forged }),
    garbage: await api('/api/me/games', { ticket: 'not-a-ticket' }),
    replayed: await api('/api/me/games', { ticket: real }),
  };
  expect(firstUse.status).toBe(200);
  for (const [name, result] of Object.entries(wrong)) expect(result.status, name).toBe(401);
  expect(wrong.replayed.body.error).toBe('票證已使用過');
  evidence.checks.ticket = { alg: decode(header).alg, iss: claims.iss, aud: claims.aud, jti: claims.jti, ttl: claims.exp - claims.iat, firstUse: firstUse.status };
  evidence.checks.wrongTickets = Object.fromEntries(Object.entries(wrong).map(([k, v]) => [k, { status: v.status, error: v.body?.error }]));

  // 7. 紀錄頁：阿明看到這局，角色勝率取自對局伺服器
  await a.getByRole('button', { name: '返回首頁' }).click();
  await a.goto(`${GAME}/#/admin`);
  await expect(a.getByText(`${gameId.slice(0, 8)}...`)).toBeVisible();
  await shot(a, '12-records-1440');

  // 8. 登出：一併登出大廳；重新整理仍是登出；再從大廳登入回到同一個大廳身分
  await a.goto(`${GAME}/`);
  await a.getByTestId('lobby-logout-button').click();
  await expect(panel(a)).toHaveAttribute('data-status', 'signed-out');
  expect((await lobbyGet(a, `${LOBBY}/api/session`)).body.user).toBeNull();
  await a.reload();
  await expect(panel(a)).toHaveAttribute('data-status', 'signed-out');
  await shot(a, '13-logout-1440');
  await b.getByRole('button', { name: '返回首頁' }).click();
  await b.getByTestId('lobby-logout-button').click();
  await expect(panel(b)).toHaveAttribute('data-status', 'signed-out');
  await shot(b, '14-logout-390');
  await a.getByTestId('lobby-login-button').click();
  await loginOnLobby(a, ming);
  await a.goto(`${GAME}/`);
  await expectSignedIn(a, ming);
  const mine = await api('/api/me/games', { ticket: await freshTicket(a) });
  expect(mine.body.games.map((g) => g.id)).toContain(gameId);

  // 9. 資料庫截圖：大廳帳號、對局伺服器 Directory 與 GameRoom
  const emails = [ming, hua, mallory].map((u) => `'${u.email}'`).join(', ');
  const lobbySql = `SELECT id, name, email, datetime(created_at / 1000, 'unixepoch') AS created_utc
FROM users WHERE email IN (${emails}) ORDER BY created_at`;
  const lobbyDbPath = LOBBY_KIND === 'fake' ? FAKE_LOBBY_DB : doFiles(WORKER_STATE_DIR, 'game-lobby-AccountStore')[0];
  const lobbyRows = readDb(lobbyDbPath, lobbySql);
  expect(lobbyRows.map((r) => r.name)).toEqual([ming.name, hua.name, mallory.name]);
  const idOf = Object.fromEntries(lobbyRows.map((r) => [r.name, r.id]));

  const [directoryPath] = doFiles(GAME_STATE_DIR, 'auto-chess-Directory');
  const gamesSql = `SELECT id, creator_id, creator_name, creator_character, opponent_id, opponent_name, opponent_character, status, winner
FROM games WHERE id = ?`;
  const gameRows = readDb(directoryPath, gamesSql, gameId);
  expect(gameRows).toEqual([{
    id: gameId,
    creator_id: idOf[ming.name], creator_name: ming.name, creator_character: 'warrior',
    opponent_id: idOf[hua.name], opponent_name: hua.name, opponent_character: 'mage',
    status: 'finished', winner: idOf[ming.name],
  }]);
  const ticketSql = 'SELECT jti, datetime(exp, \'unixepoch\') AS exp_utc FROM used_tickets WHERE jti = ?';
  const ticketRows = readDb(directoryPath, ticketSql, claims.jti);
  expect(ticketRows).toHaveLength(1);

  const roomSql = 'SELECT key, value FROM _cf_KV WHERE key = \'game\'';
  const roomRow = doFiles(GAME_STATE_DIR, 'auto-chess-GameRoom')
    .map((file) => readDb(file, roomSql)[0])
    // storage.put 的值以 V8 序列化格式存放
    .map((row) => row && deserialize(Buffer.from(row.value)))
    .find((game) => game?.id === gameId);
  expect(roomRow.status).toBe('finished');
  const roomPlayers = Object.entries(roomRow.players).map(([id, p]) => ({ id, name: p.name, character: p.character, health: p.health, isReady: p.isReady }));
  evidence.checks.db = { lobbyUsers: lobbyRows, games: gameRows, usedTicket: ticketRows[0], room: { status: roomRow.status, winner: roomRow.winner, currentRound: roomRow.currentRound, players: roomPlayers } };

  await dbShot(browser, 'd01-db-lobby-users', '大廳帳號（users）', `檔案：${lobbyDbPath}。users.id 就是票證的 sub，也是對局伺服器記錄的玩家 ID。密碼雜湊不列出。`, [
    section(lobbySql, lobbyRows),
  ]);
  await dbShot(browser, 'd02-db-game-server', '自走棋 Worker：Directory 與 GameRoom', '對局結束後讀取：建立者、對手 ID 等於大廳 users.id，名稱取自票證；用過的票證 jti 記在 used_tickets；GameRoom 存的對局狀態是 finished。', [
    section(`${directoryPath}\n${gamesSql.replace('?', `'${gameId}'`)}`, gameRows),
    section(`${ticketSql.replace('?', `'${claims.jti}'`)}`, ticketRows),
    section(`auto-chess-GameRoom/*.sqlite\n${roomSql}\n→ status = ${roomRow.status}, winner = ${roomRow.winner}, currentRound = ${roomRow.currentRound}`, roomPlayers),
  ]);

  evidence.pageErrors = errors;
  writeFileSync(`${OUT}/roundtrip.json`, `${JSON.stringify(evidence, null, 2)}\n`);
  expect(errors).toEqual([]);
});
