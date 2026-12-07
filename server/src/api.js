/**
 * 自走棋服務端 HTTP API。身分只來自大廳票證：請求內容裡的名稱或帳號一律不採用。
 * 每個需要身分的請求帶一張新票證（Authorization: Bearer），每張票證只能用一次。
 */
import { TicketError } from './lobbyTicket.js';
import { GameError, newGameId, requireCharacter, requireGameId } from './game.js';

const MAX_BODY_BYTES = 1024;
const GAME_PATH = /^\/api\/games\/([^/]+)\/(join|socket)$/;

const json = (status, body, headers = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json; charset=utf-8', ...headers } });

async function readBody(request) {
  const text = await request.text();
  if (new TextEncoder().encode(text).length > MAX_BODY_BYTES) throw new GameError(413, '請求內容太大');
  if (text.trim() === '') return {};
  try {
    const body = JSON.parse(text);
    if (body === null || typeof body !== 'object' || Array.isArray(body)) throw new Error('not an object');
    return body;
  } catch {
    throw new GameError(400, '請求內容不是有效的 JSON');
  }
}

/** 驗票並消耗 jti，回傳 { id, name }。 */
export function createAuthenticator({ verify, consumeTicket }) {
  return async (ticket) => {
    let account;
    try {
      account = await verify(ticket);
    } catch (error) {
      if (error instanceof TicketError) throw new GameError(401, error.message);
      throw error;
    }
    if (!(await consumeTicket(account.jti, account.exp))) throw new GameError(401, '票證已使用過');
    return { id: account.id, name: account.name };
  };
}

const bearer = (request) => {
  const match = /^Bearer (.+)$/.exec(request.headers.get('authorization') ?? '');
  if (!match) throw new GameError(401, '請先登入遊戲王大廳');
  return match[1];
};

/**
 * authenticate(ticket) 回傳 { id, name }；rooms 提供 create／join／socket；directory 提供 gamesOf／characterStats。
 * allowedOrigins 是可跨來源呼叫的網址；同來源請求不帶 Origin 或 Origin 等於本站。
 */
export function createApp({ authenticate, allowedOrigins, rooms, directory, newId = newGameId }) {
  const allowed = new Set(allowedOrigins);

  const corsHeaders = (origin) =>
    origin
      ? {
          'access-control-allow-origin': origin,
          'access-control-allow-methods': 'GET, POST, OPTIONS',
          'access-control-allow-headers': 'authorization, content-type',
          'access-control-max-age': '600',
          vary: 'Origin',
        }
      : {};

  async function route(request, url) {
    const { pathname } = url;
    const method = request.method;

    if (method === 'POST' && pathname === '/api/games') {
      const account = await authenticate(bearer(request));
      const character = requireCharacter((await readBody(request)).character);
      const gameId = newId();
      await rooms.create(gameId, account, character);
      return json(201, { gameId });
    }

    if (method === 'GET' && pathname === '/api/me/games') {
      const account = await authenticate(bearer(request));
      return json(200, { games: await directory.gamesOf(account.id) });
    }

    if (method === 'GET' && pathname === '/api/stats') {
      await authenticate(bearer(request));
      return json(200, { stats: await directory.characterStats() });
    }

    const match = GAME_PATH.exec(pathname);
    if (match) {
      const gameId = requireGameId(decodeURIComponent(match[1]));
      if (match[2] === 'join' && method === 'POST') {
        const account = await authenticate(bearer(request));
        const character = requireCharacter((await readBody(request)).character);
        return json(200, await rooms.join(gameId, account, character));
      }
      if (match[2] === 'socket' && method === 'GET') {
        if (request.headers.get('upgrade')?.toLowerCase() !== 'websocket') throw new GameError(426, '需要 WebSocket 連線');
        return rooms.socket(gameId, request);
      }
    }

    throw new GameError(404, '找不到這個 API');
  }

  return async (request) => {
    const url = new URL(request.url);
    const origin = request.headers.get('origin');
    const crossOrigin = origin && origin !== url.origin;
    if (crossOrigin && !allowed.has(origin)) return json(403, { error: '這個網站不能呼叫自走棋 API' });
    const cors = corsHeaders(crossOrigin ? origin : null);
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });

    try {
      const response = await route(request, url);
      if (response.status === 101) return response;
      const headers = new Headers(response.headers);
      for (const [key, value] of Object.entries(cors)) headers.set(key, value);
      return new Response(response.body, { status: response.status, headers });
    } catch (error) {
      if (error instanceof GameError) return json(error.status, { error: error.message }, cors);
      console.error('自走棋 API 錯誤', error);
      return json(500, { error: '伺服器暫時無法處理，請稍後再試' }, cors);
    }
  };
}
