import test from 'node:test';
import assert from 'node:assert/strict';
import { webcrypto } from 'node:crypto';

import { TicketError, createLobbyVerifier, jwksFetcher, verifyTicket } from '../lobby/lobbyAuth.js';
import { LobbyLoginError, lobbyLogin, lobbyPlayerName, playerNameFor } from '../lobby/lobbyLogin.js';

const { subtle } = webcrypto;
const ISSUER = 'http://lobby.test';
const KID = 'test-key';
const GAME = 'auto-chess';

const b64url = (input) => Buffer.from(input).toString('base64url');

async function makeKeys() {
  const pair = await subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  const jwk = await subtle.exportKey('jwk', pair.publicKey);
  return { privateKey: pair.privateKey, jwks: [{ ...jwk, kid: KID, alg: 'ES256', use: 'sig' }] };
}

async function sign(privateKey, payload, header = { alg: 'ES256', typ: 'JWT', kid: KID }) {
  const head = b64url(JSON.stringify(header));
  const body = b64url(JSON.stringify(payload));
  const sig = await subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, privateKey, new TextEncoder().encode(`${head}.${body}`));
  return `${head}.${body}.${b64url(Buffer.from(sig))}`;
}

const now = () => Math.floor(Date.now() / 1000);
const basePayload = (overrides = {}) => ({
  iss: ISSUER,
  sub: 'user-123',
  aud: GAME,
  name: '王小明',
  email: 'Ming@Example.com',
  iat: now(),
  exp: now() + 300,
  ...overrides,
});

function fakeAdminAuth(existing = [], takenEmails = []) {
  const users = new Map(existing.map((user) => [user.uid, user]));
  const created = [];
  const updated = [];
  return {
    users,
    created,
    updated,
    async getUser(uid) {
      if (!users.has(uid)) throw Object.assign(new Error('not found'), { code: 'auth/user-not-found' });
      return users.get(uid);
    },
    async createUser(props) {
      if (props.email && takenEmails.includes(props.email)) {
        throw Object.assign(new Error('taken'), { code: 'auth/email-already-exists' });
      }
      users.set(props.uid, props);
      created.push(props);
      return props;
    },
    async updateUser(uid, props) {
      users.set(uid, { ...users.get(uid), ...props });
      updated.push({ uid, ...props });
    },
    async createCustomToken(uid, claims) {
      return `token:${uid}:${JSON.stringify(claims)}`;
    },
  };
}

const verifierFor = (keys) => ({
  verify: (ticket) => verifyTicket(ticket, { issuer: ISSUER, audience: GAME, keys: async () => keys.jwks }),
});

test('有效票證、email 未驗證：建立不含 email 的 lobby-<id> 帳號並回傳帶大廳暱稱的自訂 token', async () => {
  const keys = await makeKeys();
  const auth = fakeAdminAuth();
  const result = await lobbyLogin({ ticket: await sign(keys.privateKey, basePayload()) }, { verifier: verifierFor(keys), auth });
  assert.equal(result.uid, 'lobby-user-123');
  assert.equal(result.name, '王小明');
  assert.equal(result.token, 'token:lobby-user-123:{"lobby":true,"lobbyName":"王小明"}');
  assert.deepEqual(auth.created, [{ uid: 'lobby-user-123', displayName: '王小明' }]);
  assert.equal(auth.updated.length, 0);
});

test('票證 email_verified 為 true：寫入 email 並標記已驗證', async () => {
  const keys = await makeKeys();
  const auth = fakeAdminAuth();
  await lobbyLogin({ ticket: await sign(keys.privateKey, basePayload({ email_verified: true })) }, { verifier: verifierFor(keys), auth });
  assert.deepEqual(auth.created, [{ uid: 'lobby-user-123', displayName: '王小明', email: 'ming@example.com', emailVerified: true }]);
});

for (const value of [false, 'true', 1, null]) {
  test(`票證 email_verified 為 ${JSON.stringify(value)}：視為未驗證，不寫入 email`, async () => {
    const keys = await makeKeys();
    const auth = fakeAdminAuth();
    await lobbyLogin({ ticket: await sign(keys.privateKey, basePayload({ email_verified: value })) }, { verifier: verifierFor(keys), auth });
    assert.deepEqual(auth.created, [{ uid: 'lobby-user-123', displayName: '王小明' }]);
  });
}

test('既有帳號：不重建，顯示名稱同步成大廳暱稱', async () => {
  const keys = await makeKeys();
  const auth = fakeAdminAuth([{ uid: 'lobby-user-123', displayName: '舊暱稱' }]);
  await lobbyLogin({ ticket: await sign(keys.privateKey, basePayload()) }, { verifier: verifierFor(keys), auth });
  assert.equal(auth.created.length, 0);
  assert.deepEqual(auth.updated, [{ uid: 'lobby-user-123', displayName: '王小明' }]);
});

test('既有帳號名稱相同：不更新', async () => {
  const keys = await makeKeys();
  const auth = fakeAdminAuth([{ uid: 'lobby-user-123', displayName: '王小明' }]);
  await lobbyLogin({ ticket: await sign(keys.privateKey, basePayload()) }, { verifier: verifierFor(keys), auth });
  assert.equal(auth.updated.length, 0);
});

test('已驗證的 email 已被其他帳號使用：改建無 email 的大廳帳號', async () => {
  const keys = await makeKeys();
  const auth = fakeAdminAuth([], ['ming@example.com']);
  await lobbyLogin({ ticket: await sign(keys.privateKey, basePayload({ email_verified: true })) }, { verifier: verifierFor(keys), auth });
  assert.deepEqual(auth.created, [{ uid: 'lobby-user-123', displayName: '王小明' }]);
});

const rejects = async (payloadOrTicket, message, { tamper = false } = {}) => {
  const keys = await makeKeys();
  let ticket = typeof payloadOrTicket === 'string' ? payloadOrTicket : await sign(keys.privateKey, payloadOrTicket);
  if (tamper) {
    const [head, , sig] = ticket.split('.');
    ticket = `${head}.${b64url(JSON.stringify(basePayload({ sub: 'someone-else' })))}.${sig}`;
  }
  const auth = fakeAdminAuth();
  await assert.rejects(lobbyLogin({ ticket }, { verifier: verifierFor(keys), auth }), (error) => {
    assert.ok(error instanceof LobbyLoginError);
    assert.equal(error.message, message);
    return true;
  });
  assert.equal(auth.created.length, 0);
};

test('票證給別款遊戲：拒絕', () => rejects(basePayload({ aud: 'memory' }), '票證不是給這款遊戲的'));
test('aud 陣列含本遊戲：接受', async () => {
  const keys = await makeKeys();
  const account = await verifierFor(keys).verify(await sign(keys.privateKey, basePayload({ aud: ['memory', GAME] })));
  assert.equal(account.id, 'user-123');
});
test('竄改 payload：簽章無效', () => rejects(basePayload(), '票證簽章無效', { tamper: true }));
test('過期票證：拒絕', () => rejects(basePayload({ iat: now() - 900, exp: now() - 600 }), '票證已過期'));
test('簽發時間在未來：拒絕', () => rejects(basePayload({ iat: now() + 600 }), '票證時間無效'));
test('簽發者不符：拒絕', () => rejects(basePayload({ iss: 'https://evil.test' }), '票證簽發者不符'));
test('帳號 id 含非法字元：拒絕', () => rejects(basePayload({ sub: '../admin' }), '票證帳號格式不符'));
test('缺帳號：拒絕', () => rejects(basePayload({ sub: '' }), '票證缺少帳號'));
test('不是 JWT：格式錯誤', () => rejects('not-a-ticket', '票證格式錯誤'));
test('演算法不是 ES256：拒絕', async () => {
  const keys = await makeKeys();
  const ticket = await sign(keys.privateKey, basePayload(), { alg: 'none', kid: KID });
  await assert.rejects(verifierFor(keys).verify(ticket), /票證演算法不符/);
});
test('找不到公鑰 kid：拒絕', async () => {
  const keys = await makeKeys();
  const ticket = await sign(keys.privateKey, basePayload(), { alg: 'ES256', kid: 'other' });
  await assert.rejects(verifierFor(keys).verify(ticket), /找不到對應的大廳公鑰/);
});
test('缺票證：拒絕', async () => {
  await assert.rejects(lobbyLogin({}, { verifier: { verify: async () => ({}) }, auth: fakeAdminAuth() }), /缺少大廳票證/);
});
test('驗證器丟出非票證錯誤：原樣拋出', async () => {
  const boom = new Error('boom');
  await assert.rejects(lobbyLogin({ ticket: 'a.b.c' }, { verifier: { verify: async () => { throw boom; } }, auth: fakeAdminAuth() }), (error) => error === boom);
});

test('取不到公鑰：回報連線失敗', async () => {
  const keys = jwksFetcher(ISSUER, async () => {
    throw new Error('ECONNREFUSED');
  });
  await assert.rejects(keys(), (error) => error instanceof TicketError && error.message === '無法取得大廳公鑰（連線失敗）');
});

test('公鑰 HTTP 錯誤、格式錯誤與快取', async () => {
  let calls = 0;
  await assert.rejects(jwksFetcher(ISSUER, async () => ({ ok: false, status: 503 }))(), /HTTP 503/);
  await assert.rejects(jwksFetcher(ISSUER, async () => ({ ok: true, json: async () => ({}) }))(), /格式錯誤/);
  const good = jwksFetcher(ISSUER, async () => {
    calls += 1;
    return { ok: true, json: async () => ({ keys: [{ kid: KID }] }) };
  });
  await good();
  await good();
  assert.equal(calls, 1);
});

test('createLobbyVerifier 以 origin 當簽發者並去掉結尾斜線', async () => {
  const keys = await makeKeys();
  const verifier = createLobbyVerifier(GAME, `${ISSUER}/`, async (url) => {
    assert.equal(url, `${ISSUER}/.well-known/jwks.json`);
    return { ok: true, json: async () => ({ keys: keys.jwks }) };
  });
  assert.equal(verifier.issuer, ISSUER);
  const account = await verifier.verify(await sign(keys.privateKey, basePayload()));
  assert.deepEqual(account, { id: 'user-123', name: '王小明', email: 'ming@example.com', emailVerified: false });
  const noName = await verifier.verify(await sign(keys.privateKey, basePayload({ name: '  ', email: '' })));
  assert.deepEqual(noName, { id: 'user-123', name: '大廳玩家', email: null, emailVerified: false });
});

test('playerNameFor：大廳 token 用伺服器記下的暱稱，其他登入用客戶端名字', () => {
  assert.equal(playerNameFor({ auth: { token: { lobby: true, lobbyName: '王小明' } } }, '冒名者'), '王小明');
  assert.equal(playerNameFor({ auth: { token: { lobby: true } } }, '訪客_0001'), '訪客_0001');
  assert.equal(playerNameFor({ auth: { token: { lobbyName: '王小明' } } }, '訪客_0001'), '訪客_0001');
  assert.equal(playerNameFor({ auth: { token: {} } }, '訪客_0001'), '訪客_0001');
  assert.equal(playerNameFor({}, '訪客_0001'), '訪客_0001');
});

test('lobbyPlayerName：大廳暱稱超過上限時依字元截斷，未超過時原樣', () => {
  assert.equal(lobbyPlayerName('王小明', 20), '王小明');
  assert.equal(lobbyPlayerName('一二三四五六七八九十一二三四五六七八九十多', 20), '一二三四五六七八九十一二三四五六七八九十');
  assert.equal(lobbyPlayerName('😀😀😀', 2), '😀😀');
});

test('票證給別款遊戲（情書）：自走棋拒絕', () => rejects(basePayload({ aud: 'love-letter' }), '票證不是給這款遊戲的'));
