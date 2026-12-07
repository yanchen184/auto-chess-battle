/**
 * 大廳帳號端對端實測：測試大廳（fakeLobby.mjs）＋ Firebase 模擬器＋真實畫面。
 * 截圖與 roundtrip.json 寫到 SCREENSHOT_DIR。
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { expect, test } from '@playwright/test';
import { FAKE_LOBBY_DB, GAME_ORIGIN, LOBBY_ORIGIN, SCREENSHOT_DIR } from './lobbyTarget.mjs';

const LOBBY = LOBBY_ORIGIN;
const GAME = GAME_ORIGIN;
const PROJECT = 'demo-auto-chess';
const RTDB = 'http://127.0.0.1:19000';
const FUNCTIONS = `http://127.0.0.1:15001/${PROJECT}/us-central1`;
const AUTH = 'http://127.0.0.1:19099';
const FIRESTORE = `http://127.0.0.1:18080/v1/projects/${PROJECT}/databases/(default)/documents`;
const TICKET_URL = `${LOBBY}/api/ticket?aud=auto-chess`;
const OUT = SCREENSHOT_DIR;
const RUN = Date.now().toString(36);
const PASSWORD = 'auto-chess-2026';
/** 只放行本機：遊戲、大廳與模擬器 */
const LOCAL = /^(https?|wss?):\/\/(127\.0\.0\.1|localhost)[:/]/;

/** 固定出牌：戰士阿明三回合內擊倒法師小花（與 onlineMatch.emulator.test.js 的 ONLINE-10 相同） */
const ROUNDS = [
  { ming: ['前進1格'], hua: ['前進1格'] },
  { ming: ['前進1格', '猛擊'], hua: ['火球術'] },
  { ming: ['猛擊'], hua: ['火球術'] },
];

const account = (name, tag) => ({ name, email: `${tag}-${RUN}@example.test` });
const evidence = { run: RUN, lobby: { origin: LOBBY }, accounts: {}, uids: {}, checks: {} };

mkdirSync(OUT, { recursive: true });

async function shot(page, name) {
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${OUT}/${name}.png` });
}

/** 每位玩家一個獨立 browser context，大廳 cookie 與 Firebase 登入互不影響 */
async function newPlayer(browser, errors) {
  const context = await browser.newContext();
  await context.route((url) => !LOCAL.test(url.href), (route) => route.abort());
  await context.routeWebSocket((url) => !LOCAL.test(url.href), (ws) => ws.close());
  const page = await context.newPage();
  page.on('pageerror', (error) => errors.push(error.message));
  return page;
}

/** 大廳登入頁註冊；大廳只導回同源或 *.yanchen.app，所以本機會停在大廳首頁 */
async function registerOnLobby(page, user, shotName) {
  await expect(page).toHaveURL(/\/login\.html/);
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
  await expect(page).toHaveURL(/\/login\.html/);
  const form = page.locator('#form-login');
  await form.locator('input[name=email]').fill(user.email);
  await form.locator('input[name=password]').fill(PASSWORD);
  await form.locator('button[type=submit]').click();
  await page.waitForURL((url) => !url.pathname.startsWith('/login'));
}

const panel = (page) => page.getByTestId('lobby-account-panel');

async function enterWithLobby(page, user) {
  await expect(panel(page)).toHaveAttribute('data-status', 'signed-in');
  const enter = page.getByTestId('lobby-enter-button');
  await expect(enter).toHaveText(`以大廳帳號「${user.name}」進入`);
  await enter.click();
  // 第一次呼叫 lobbyLogin 時 Functions 模擬器要冷啟動
  await expect(panel(page)).toHaveAttribute('data-status', 'lobby-player', { timeout: 60000 });
  await expect(page.getByTestId('lobby-player-name')).toHaveText(user.name);
}

/** 從遊戲頁面用瀏覽器的大廳 cookie 讀大廳 API（跟遊戲 SDK 一樣走 CORS + credentials） */
const lobbyGet = (page, url) => page.evaluate(async (u) => {
  const response = await fetch(u, { credentials: 'include' });
  return { status: response.status, body: await response.json() };
}, url);

/** 拿這個 context 的大廳票證，走與遊戲相同的 lobbyLogin → signInWithCustomToken，取得同一個 uid 的 ID token */
async function lobbyIdToken(page) {
  const { status, body } = await lobbyGet(page, TICKET_URL);
  expect(status).toBe(200);
  const login = await callable('lobbyLogin', { ticket: body.ticket });
  expect(login.status).toBe(200);
  const sign = await fetch(`${AUTH}/identitytoolkit.googleapis.com/v1/accounts:signInWithCustomToken?key=demo-api-key`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ token: login.body.result.token, returnSecureToken: true }),
  });
  const { idToken } = await sign.json();
  return { uid: login.body.result.uid, idToken };
}

async function callable(name, data, idToken) {
  const response = await fetch(`${FUNCTIONS}/${name}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(idToken ? { Authorization: `Bearer ${idToken}` } : {}) },
    body: JSON.stringify({ data }),
  });
  return { status: response.status, body: await response.json() };
}

/** 以玩家 ID token 走安全規則存取 RTDB */
async function rtdb(method, path, idToken, body) {
  const auth = idToken ? `&auth=${idToken}` : '';
  const response = await fetch(`${RTDB}/${path}.json?ns=${PROJECT}${auth}`, {
    method,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await response.text();
  return { status: response.status, error: response.ok ? null : (JSON.parse(text).error ?? text.slice(0, 120)) };
}

/** 模擬器管理者讀取，不受安全規則限制 */
async function ownerRead(path) {
  const response = await fetch(`${RTDB}/${path}.json?ns=${PROJECT}`, { headers: { Authorization: 'Bearer owner' } });
  return response.json();
}

function fromFirestore(value) {
  if ('stringValue' in value) return value.stringValue;
  if ('integerValue' in value) return Number(value.integerValue);
  if ('doubleValue' in value) return value.doubleValue;
  if ('booleanValue' in value) return value.booleanValue;
  if ('nullValue' in value) return null;
  if ('timestampValue' in value) return value.timestampValue;
  if ('arrayValue' in value) return (value.arrayValue.values ?? []).map(fromFirestore);
  if ('mapValue' in value) return fields(value.mapValue.fields ?? {});
  return value;
}
const fields = (map) => Object.fromEntries(Object.entries(map).map(([k, v]) => [k, fromFirestore(v)]));

async function firestoreList(collection) {
  const response = await fetch(`${FIRESTORE}/${collection}`, { headers: { Authorization: 'Bearer owner' } });
  const { documents = [] } = await response.json();
  return documents.map((d) => ({ id: d.name.split('/').pop(), ...fields(d.fields ?? {}) }));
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

/** 用 page.route 把大廳回給遊戲的票證換掉，模擬錯誤或偽造的票證 */
async function serveTicket(page, ticket) {
  await page.unroute(TICKET_URL);
  await page.route(TICKET_URL, (route) => route.fulfill({
    status: 200,
    contentType: 'application/json',
    headers: { 'Access-Control-Allow-Origin': GAME, 'Access-Control-Allow-Credentials': 'true' },
    body: JSON.stringify({ ticket, expiresIn: 300 }),
  }));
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

test('大廳帳號登入、伺服器身分權限、完整對局、錯票與登出', async ({ browser }) => {
  const errors = [];
  const ming = account('大廳阿明', 'ming');
  const hua = account('大廳小花', 'hua');
  const mallory = account('大廳試錯', 'mallory');
  evidence.accounts = { ming, hua, mallory };

  // 1. 阿明：首頁看到大廳帳號區 → 到大廳註冊 → 回遊戲一鍵以大廳帳號進入
  const a = await newPlayer(browser, errors);
  await a.goto('/');
  await expect(panel(a)).toHaveAttribute('data-status', 'signed-out');
  await expect(a.getByTestId('lobby-login-button')).toHaveText('登入遊戲王大廳');
  await shot(a, '01-home-signed-out');
  await a.getByTestId('lobby-login-button').click();
  await registerOnLobby(a, ming, '02-lobby-register');
  await a.goto(`${GAME}/`);
  await expect(panel(a)).toHaveAttribute('data-status', 'signed-in');
  await shot(a, '03-lobby-enter-button');
  await enterWithLobby(a, ming);
  await expect(a.locator('#playerName')).toBeDisabled();
  await shot(a, '04-lobby-player');

  // 2. 阿明選戰士建立對戰
  await a.getByRole('button', { name: '創建新遊戲' }).click();
  await a.getByText('戰士', { exact: true }).first().click();
  await a.getByRole('button', { name: '創建新遊戲' }).click();
  await a.waitForURL(/#\/game\/[^/]+$/);
  const gameId = decodeURIComponent(a.url().split('#/game/')[1]);
  evidence.gameId = gameId;
  await expect(a.getByText('等待對手加入...')).toBeVisible();
  await shot(a, '05-waiting-opponent');

  // 3. 小花用大廳帳號進入，選法師加入，名稱欄刻意改成「冒名者」
  const b = await newPlayer(browser, errors);
  await b.goto(`${LOBBY}/login.html`);
  await registerOnLobby(b, hua);
  await b.goto(`${GAME}/`);
  await enterWithLobby(b, hua);
  await b.locator('#gameId').fill(gameId);
  await b.getByRole('button', { name: '加入遊戲' }).click();
  await b.getByText('法師', { exact: true }).first().click();
  await b.getByPlaceholder('輸入你的名稱').fill('冒名者');
  await shot(b, '06-join-as-impostor-name');
  await b.getByRole('button', { name: '加入遊戲' }).click();
  await b.waitForURL(new RegExp(`#/game/${gameId}$`));
  await expect(a.getByText('請選擇卡牌並確認')).toBeVisible();
  await expect(b.getByText('請選擇卡牌並確認')).toBeVisible();
  await shot(a, '07-table-ming');
  await shot(b, '08-table-hua');

  const joinedGame = await ownerRead(`games/${gameId}`);
  const uidByName = Object.fromEntries(Object.entries(joinedGame.players).map(([uid, p]) => [p.name, uid]));
  const tokens = { ming: await lobbyIdToken(a), hua: await lobbyIdToken(b) };
  expect(uidByName[ming.name]).toBe(tokens.ming.uid);
  expect(uidByName[hua.name]).toBe(tokens.hua.uid);
  expect(tokens.ming.uid).toMatch(/^lobby-/);
  evidence.uids = { ming: tokens.ming.uid, hua: tokens.hua.uid };

  // 4. 伺服器身分權限：不在這局的大廳帳號與未登入呼叫都被拒絕
  const m = await newPlayer(browser, errors);
  await m.goto(`${LOBBY}/login.html`);
  await registerOnLobby(m, mallory);
  await m.goto(`${GAME}/`);
  const outsider = await lobbyIdToken(m);
  evidence.uids.mallory = outsider.uid;
  const outsiderChecks = {
    submitCards: await callable('submitCards', { gameId, cardIds: ['move_forward_1'] }, outsider.idToken),
    executeRound: await callable('executeRound', { gameId }, outsider.idToken),
    submitSignedOut: await callable('submitCards', { gameId, cardIds: ['move_forward_1'] }),
  };
  expect(outsiderChecks.submitCards.body.error.status).toBe('NOT_FOUND');
  expect(outsiderChecks.executeRound.body.error.status).toBe('NOT_FOUND');
  expect(outsiderChecks.submitSignedOut.body.error.status).toBe('UNAUTHENTICATED');
  const outsiderRead = await rtdb('GET', `games/${gameId}`, outsider.idToken);
  expect(outsiderRead.status).toBe(401);
  evidence.checks.outsider = {
    submitCards: outsiderChecks.submitCards.body.error,
    executeRound: outsiderChecks.executeRound.body.error,
    submitSignedOut: outsiderChecks.submitSignedOut.body.error,
    readGame: outsiderRead,
  };
  expect(JSON.stringify(await ownerRead(`games/${gameId}`))).toBe(JSON.stringify(joinedGame));

  // 5. 三回合用畫面打完；第一回合雙方確認後檢查出牌保密與寫入權限
  evidence.checks.rounds = [];
  for (const [index, round] of ROUNDS.entries()) {
    await playCards(a, round.ming);
    await playCards(b, round.hua);
    await expect(a.getByText('雙方已確認，可以執行回合')).toBeVisible();
    if (index === 0) {
      await shot(a, '09-both-confirmed');
      const base = `games/${gameId}`;
      const access = {
        readOwnSecret: await rtdb('GET', `gameSecrets/${gameId}/${tokens.hua.uid}`, tokens.hua.idToken),
        readOtherSecret: await rtdb('GET', `gameSecrets/${gameId}/${tokens.ming.uid}`, tokens.hua.idToken),
        readMemberGame: await rtdb('GET', base, tokens.hua.idToken),
        readGameSignedOut: await rtdb('GET', base, null),
        writeStatus: await rtdb('PUT', `${base}/status`, tokens.hua.idToken, 'finished'),
        writeOwnName: await rtdb('PUT', `${base}/players/${tokens.hua.uid}/name`, tokens.hua.idToken, '改名'),
        writeOwnSecret: await rtdb('PUT', `gameSecrets/${gameId}/${tokens.hua.uid}`, tokens.hua.idToken, { round: 1, cards: ['attack_meteor'] }),
      };
      const resubmit = await callable('submitCards', { gameId, cardIds: ['move_backward_1'] }, tokens.hua.idToken);
      expect(access.readOwnSecret.status).toBe(200);
      expect(access.readMemberGame.status).toBe(200);
      for (const key of ['readOtherSecret', 'readGameSignedOut', 'writeStatus', 'writeOwnName', 'writeOwnSecret']) {
        expect(access[key].status, key).toBe(401);
      }
      expect(resubmit.body.error.status).toBe('FAILED_PRECONDITION');
      evidence.checks.access = { ...access, resubmit: { status: resubmit.status, error: resubmit.body.error } };
    }
    await a.getByRole('button', { name: '執行回合' }).click();
    await expect.poll(async () => (await ownerRead(`games/${gameId}/currentRound`)), { timeout: 30000 }).toBe(index + 1);
    evidence.checks.rounds.push({ round: index + 1, ming: round.ming, hua: round.hua });
    if (index < ROUNDS.length - 1) await expect(a.getByText(`回合 ${index + 1}`, { exact: true })).toBeVisible();
  }

  await expect(a.getByText('勝利！')).toBeVisible({ timeout: 30000 });
  await expect(b.getByText('失敗！')).toBeVisible({ timeout: 30000 });
  await shot(a, '10-finished-ming-win');
  await shot(b, '11-finished-hua-lose');
  const finished = await ownerRead(`games/${gameId}`);
  expect(finished.status).toBe('finished');
  // 6. 伺服器採用大廳暱稱，不採用客戶端送的「冒名者」
  expect(finished.players[tokens.hua.uid].name).toBe(hua.name);
  expect(await ownerRead(`gameSecrets/${gameId}`)).toBeNull();
  evidence.checks.game = {
    status: finished.status,
    currentRound: finished.currentRound,
    players: Object.fromEntries(Object.entries(finished.players).map(([uid, p]) => [p.name, { uid, health: p.health ?? null }])),
  };

  // 7. 錯票：試錯在首頁把大廳回給遊戲的票證換成別款遊戲的、偽造帳號的、亂碼，各自被伺服器拒絕
  await m.reload();
  await expect(panel(m)).toHaveAttribute('data-status', 'signed-in');
  const chess = await lobbyGet(m, `${LOBBY}/api/ticket?aud=chess`);
  const real = await lobbyGet(m, TICKET_URL);
  const [header, payload, signature] = real.body.ticket.split('.');
  const claims = decode(payload);
  expect(decode(header).alg).toBe('ES256');
  expect(claims.iss).toBe(LOBBY);
  expect(claims.aud).toBe('auto-chess');
  evidence.checks.ticket = { alg: decode(header).alg, kid: decode(header).kid ?? null, iss: claims.iss, aud: claims.aud, ttl: claims.exp - claims.iat };
  const forged = `${header}.${encode({ ...claims, sub: tokens.ming.uid.replace(/^lobby-/, '') })}.${signature}`;
  const wrong = [
    ['12-wrong-ticket-audience', chess.body.ticket, '票證不是給這款遊戲的'],
    ['13-wrong-ticket-forged', forged, '票證簽章無效'],
    ['14-wrong-ticket-garbage', 'not-a-ticket', '票證格式錯誤'],
  ];
  evidence.checks.wrongTickets = [];
  for (const [name, ticket, message] of wrong) {
    await serveTicket(m, ticket);
    await m.getByTestId('lobby-enter-button').click();
    await expect(m.getByTestId('lobby-error')).toHaveText(message);
    await expect(panel(m)).toHaveAttribute('data-status', 'signed-in');
    await shot(m, name);
    evidence.checks.wrongTickets.push({ case: name, shown: await m.getByTestId('lobby-error').innerText() });
  }
  await m.unroute(TICKET_URL);
  await enterWithLobby(m, mallory);
  await shot(m, '15-real-ticket-after-wrong');

  // 8. 登出：一併登出大廳；阿明再從大廳登入回到同一個 uid
  await a.getByRole('button', { name: '返回首頁' }).click();
  await expect(panel(a)).toHaveAttribute('data-status', 'lobby-player');
  await a.getByTestId('lobby-logout-button').click();
  await expect(panel(a)).toHaveAttribute('data-status', 'signed-out');
  expect((await lobbyGet(a, `${LOBBY}/api/session`)).body.user).toBeNull();
  await a.reload();
  await expect(panel(a)).toHaveAttribute('data-status', 'signed-out');
  await expect(a.locator('#playerName')).toBeEnabled();
  await shot(a, '16-logout');

  await a.getByTestId('lobby-login-button').click();
  await loginOnLobby(a, ming);
  await a.goto(`${GAME}/`);
  await enterWithLobby(a, ming);
  const relogin = await lobbyIdToken(a);
  expect(relogin.uid).toBe(tokens.ming.uid);
  await shot(a, '17-relogin-same-uid');
  evidence.checks.relogin = { uid: relogin.uid, sameAsBefore: relogin.uid === tokens.ming.uid };

  // 9. 資料庫截圖：大廳 SQLite、Auth 模擬器帳號、RTDB 對局與權限、Firestore 紀錄
  const emails = [ming, hua, mallory].map((u) => `'${u.email}'`).join(', ');
  const lobbySql = `SELECT id, name, email, datetime(created_at / 1000, 'unixepoch') AS created_utc
FROM users WHERE email IN (${emails}) ORDER BY created_at`;
  const sessionSql = `SELECT u.name, COUNT(s.token_hash) AS active_sessions
FROM users u LEFT JOIN sessions s ON s.user_id = u.id
WHERE u.email IN (${emails}) GROUP BY u.id ORDER BY u.created_at`;
  const lobbyDb = new DatabaseSync(FAKE_LOBBY_DB, { readOnly: true });
  const lobbyRows = lobbyDb.prepare(lobbySql).all();
  const sessionRows = lobbyDb.prepare(sessionSql).all();
  lobbyDb.close();
  expect(lobbyRows.map((r) => r.name)).toEqual([ming.name, hua.name, mallory.name]);
  await dbShot(browser, 'd01-db-lobby-users', '測試大廳 SQLite：users 與 sessions', `檔案：${FAKE_LOBBY_DB}。三個大廳帳號；阿明登出後重新登入，所以只剩新的 session。密碼雜湊不列出。`, [
    section(lobbySql, lobbyRows),
    section(sessionSql, sessionRows),
  ]);

  const authUrl = `${AUTH}/identitytoolkit.googleapis.com/v1/projects/${PROJECT}/accounts:query`;
  const authRes = await fetch(authUrl, {
    method: 'POST',
    headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' },
    body: JSON.stringify({ returnUserInfo: true }),
  });
  // lobby claim 由 custom token 帶進 ID token，不寫進使用者記錄，所以從本次取得的 ID token 解出來對照
  const claimsByUid = new Map([tokens.ming, tokens.hua, outsider].map((t) => {
    const { lobby, lobbyName } = decode(t.idToken.split('.')[1]);
    return [t.uid, { lobby, lobbyName }];
  }));
  const authRows = ((await authRes.json()).userInfo ?? [])
    .sort((x, y) => Number(x.createdAt) - Number(y.createdAt))
    .map((u) => ({ localId: u.localId, displayName: u.displayName ?? null, idTokenClaims: claimsByUid.get(u.localId) ?? null }));
  for (const row of lobbyRows) {
    const auth = authRows.find((r) => r.localId === `lobby-${row.id}`);
    expect(auth?.displayName).toBe(row.name);
    expect(auth?.idTokenClaims).toEqual({ lobby: true, lobbyName: row.name });
  }
  await dbShot(browser, 'd02-db-auth-accounts', 'Firebase Auth 模擬器帳號', 'uid = lobby-<大廳 users.id>，顯示名稱等於大廳暱稱；idTokenClaims 取自各帳號本次 ID token 的 lobby 宣告（不存於使用者記錄）。', [
    section(`POST ${authUrl}\nAuthorization: Bearer owner   {"returnUserInfo": true}`, authRows),
  ]);

  const gameRows = Object.entries(finished.players).map(([uid, p]) => ({ uid, name: p.name, character: p.character ?? null, health: p.health ?? null, isReady: p.isReady ?? null }));
  const accessRows = [
    ...Object.entries(evidence.checks.outsider).map(([check, r]) => ({ who: '大廳試錯（非成員）', check, status: r.status, error: r.error ?? r.message ?? null })),
    ...Object.entries(evidence.checks.access).map(([check, r]) => ({ who: '大廳小花（成員）', check, status: r.status, error: r.error ?? null })),
  ];
  await dbShot(browser, 'd03-db-rtdb-game', 'Realtime Database 模擬器：對局與權限檢查', '對局結束後讀取：小花送出「冒名者」，伺服器存的是大廳暱稱；回合結算後 gameSecrets 已清空；越權讀寫都是 401 或被 callable 拒絕。', [
    section(`GET ${RTDB}/games/${gameId}.json?ns=${PROJECT}\nAuthorization: Bearer owner   (模擬器管理者讀取，不受安全規則限制)\n→ status = ${finished.status}, currentRound = ${finished.currentRound}`, gameRows),
    section(`GET ${RTDB}/gameSecrets/${gameId}.json?ns=${PROJECT}  (Bearer owner)\n→ ${JSON.stringify(await ownerRead(`gameSecrets/${gameId}`))}`, []),
    section('玩家 ID token 的 RTDB REST 存取（?auth=<idToken>）與 callable 呼叫', accessRows),
  ]);

  const fsGames = (await firestoreList('games')).filter((d) => d.id === gameId);
  const fsMoves = (await firestoreList('game_moves')).filter((d) => d.gameId === gameId)
    .sort((x, y) => x.roundNumber - y.roundNumber)
    .map((d) => ({ roundNumber: d.roundNumber, moves: d.moves }));
  const fsHistory = (await firestoreList('game_history')).filter((d) => d.gameId === gameId);
  expect(fsGames).toHaveLength(1);
  expect(fsGames[0].creatorName).toBe(ming.name);
  expect(fsGames[0].opponentName).toBe(hua.name);
  expect(fsGames[0].status).toBe('finished');
  expect(fsMoves).toHaveLength(ROUNDS.length);
  expect(fsHistory).toHaveLength(1);
  evidence.checks.firestore = { game: fsGames[0], moves: fsMoves.length, history: fsHistory[0] };
  await dbShot(browser, 'd04-db-firestore', 'Firestore 模擬器：對局紀錄', 'games 的建立者與對手名稱是大廳暱稱；每回合一筆 game_moves；結束時寫一筆 game_history。', [
    section(`GET ${FIRESTORE}/games  (Bearer owner)  → id = ${gameId}`, fsGames.map(({ id, creatorId, creatorName, creatorCharacter, opponentId, opponentName, opponentCharacter, status, winner }) => ({ id, creatorId, creatorName, creatorCharacter, opponentId, opponentName, opponentCharacter, status, winner }))),
    section(`GET ${FIRESTORE}/game_moves  (Bearer owner)  → gameId = ${gameId}`, fsMoves),
    section(`GET ${FIRESTORE}/game_history  (Bearer owner)  → gameId = ${gameId}`, fsHistory.map(({ gameId: g, winner, players, totalRounds, endedAt }) => ({ gameId: g, winner, players, totalRounds, endedAt }))),
  ]);

  evidence.pageErrors = errors;
  writeFileSync(`${OUT}/roundtrip.json`, `${JSON.stringify(evidence, null, 2)}\n`);
  expect(errors).toEqual([]);
});
