import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createApp, createAuthenticator } from '../src/api.js';
import { createDirectory } from '../src/directory.js';
import { verifyTicket } from '../src/lobbyTicket.js';
import { ISSUER, claims, createSigner } from './tickets.js';
import { memorySql } from './sqlite.js';

const ORIGIN = 'https://autochess.example';
const signer = await createSigner();

function setup() {
  const directory = createDirectory(memorySql());
  const calls = [];
  const authenticate = createAuthenticator({
    verify: (ticket) => verifyTicket(ticket, { issuer: ISSUER, audience: 'auto-chess', keys: async () => [signer.jwk] }),
    consumeTicket: (jti, exp) => directory.consumeTicket(jti, exp),
  });
  const rooms = {
    create: async (...args) => calls.push(['create', ...args]),
    join: async (gameId, account, character) => {
      calls.push(['join', gameId, account, character]);
      return { gameId, rejoined: false };
    },
    socket: async (gameId) => new Response(`socket:${gameId}`, { status: 200 }),
  };
  const app = createApp({ authenticate, allowedOrigins: [ORIGIN], rooms, directory, newId: () => 'NEWGAME' });
  return { app, calls, directory };
}

const ticket = (overrides) => signer.sign(claims(overrides));
const request = async (app, path, { method = 'GET', body, bearer, origin, headers = {} } = {}) => {
  const res = await app(
    new Request(`https://api.example${path}`, {
      method,
      body: typeof body === 'string' ? body : body && JSON.stringify(body),
      headers: { ...(bearer ? { authorization: `Bearer ${bearer}` } : {}), ...(origin ? { origin } : {}), ...headers },
    }),
  );
  return { status: res.status, headers: res.headers, body: res.headers.get('content-type')?.includes('json') ? await res.json() : await res.text() };
};

describe('HTTP API', () => {
  it('建立對局：身分來自票證，請求內容裡的名稱不採用', async () => {
    const { app, calls } = setup();
    const res = await request(app, '/api/games', { method: 'POST', bearer: await ticket({ sub: 'alice', name: '阿明' }), body: { character: 'warrior', name: 'hacker' } });
    assert.deepEqual([res.status, res.body], [201, { gameId: 'NEWGAME' }]);
    assert.deepEqual(calls[0], ['create', 'NEWGAME', { id: 'alice', name: '阿明' }, 'warrior']);
  });

  it('沒帶票、壞票、別的遊戲的票、重用的票都回 401', async () => {
    const { app } = setup();
    const body = { character: 'warrior' };
    assert.equal((await request(app, '/api/games', { method: 'POST', body })).status, 401);
    assert.equal((await request(app, '/api/games', { method: 'POST', body, bearer: 'garbage' })).status, 401);
    assert.equal((await request(app, '/api/games', { method: 'POST', body, bearer: await ticket({ aud: 'spire' }) })).status, 401);
    const once = await ticket();
    assert.equal((await request(app, '/api/games', { method: 'POST', body, bearer: once })).status, 201);
    const reused = await request(app, '/api/games', { method: 'POST', body, bearer: once });
    assert.deepEqual([reused.status, reused.body], [401, { error: '票證已使用過' }]);
  });

  it('加入對局帶遊戲 ID 與角色；格式不符回 400', async () => {
    const { app, calls } = setup();
    const res = await request(app, '/api/games/G1/join', { method: 'POST', bearer: await ticket({ sub: 'bob', name: 'Bob' }), body: { character: 'mage' } });
    assert.deepEqual([res.status, res.body], [200, { gameId: 'G1', rejoined: false }]);
    assert.deepEqual(calls[0], ['join', 'G1', { id: 'bob', name: 'Bob' }, 'mage']);
    assert.equal((await request(app, '/api/games/G1/join', { method: 'POST', bearer: await ticket(), body: { character: 'dragon' } })).status, 400);
    assert.equal((await request(app, '/api/games/a%20b/join', { method: 'POST', bearer: await ticket(), body: { character: 'mage' } })).status, 400);
  });

  it('請求內容超過 1KB 回 413，不是 JSON 回 400', async () => {
    const { app } = setup();
    assert.equal((await request(app, '/api/games', { method: 'POST', bearer: await ticket(), body: { character: 'x'.repeat(2000) } })).status, 413);
    assert.equal((await request(app, '/api/games', { method: 'POST', bearer: await ticket(), body: '[1]' })).status, 400);
  });

  it('我的對局與角色勝率需要登入', async () => {
    const { app, directory } = setup();
    directory.recordGame({ id: 'g1', creatorId: 'alice', creatorName: 'A', creatorCharacter: 'warrior', opponentId: null, opponentName: null, opponentCharacter: null, status: 'waiting', winner: null, createdAt: 1, updatedAt: 1 });
    assert.equal((await request(app, '/api/me/games')).status, 401);
    const mine = await request(app, '/api/me/games', { bearer: await ticket({ sub: 'alice' }) });
    assert.deepEqual(mine.body.games.map((g) => g.id), ['g1']);
    const stats = await request(app, '/api/stats', { bearer: await ticket() });
    assert.equal(stats.status, 200);
    assert.ok(Array.isArray(stats.body.stats));
  });

  it('WebSocket 路徑需要 upgrade 標頭', async () => {
    const { app } = setup();
    assert.equal((await request(app, '/api/games/G1/socket')).status, 426);
    const res = await request(app, '/api/games/G1/socket', { headers: { upgrade: 'websocket' } });
    assert.equal(res.body, 'socket:G1');
  });

  it('CORS：允許的來源帶標頭，其他來源回 403；未知路徑回 404', async () => {
    const { app } = setup();
    const preflight = await request(app, '/api/games', { method: 'OPTIONS', origin: ORIGIN });
    assert.equal(preflight.status, 204);
    assert.equal(preflight.headers.get('access-control-allow-origin'), ORIGIN);
    const ok = await request(app, '/api/me/games', { origin: ORIGIN });
    assert.equal(ok.headers.get('access-control-allow-origin'), ORIGIN);
    assert.equal((await request(app, '/api/me/games', { origin: 'https://evil.example' })).status, 403);
    assert.equal((await request(app, '/api/nope')).status, 404);
  });
});
