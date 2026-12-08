/**
 * Cloudflare Worker 入口：提供遊戲靜態檔（assets）與 /api/*。
 * 每局一個 GameRoom（Durable Object），全域一個 Directory（Durable Object）記錄用過的票證與對局索引。
 */
import { DurableObject } from 'cloudflare:workers';
import { createApp, createAuthenticator } from './api.js';
import { createDirectory } from './directory.js';
import { GameError } from './game.js';
import { createLobbyVerifier } from './lobbyTicket.js';
import { withRange } from './media.js';
import { createRoom } from './room.js';

const DIRECTORY_NAME = 'global';

const directoryOf = (env) => env.DIRECTORY.get(env.DIRECTORY.idFromName(DIRECTORY_NAME));
const roomOf = (env, gameId) => env.ROOMS.get(env.ROOMS.idFromName(gameId));

let verifierCache = null;
function verifierFor(env) {
  if (verifierCache?.origin !== env.LOBBY_ORIGIN) {
    verifierCache = { origin: env.LOBBY_ORIGIN, verify: createLobbyVerifier({ origin: env.LOBBY_ORIGIN }) };
  }
  return verifierCache.verify;
}

const authenticatorFor = (env) =>
  createAuthenticator({ verify: verifierFor(env), consumeTicket: (jti, exp) => directoryOf(env).consumeTicket(jti, exp) });

// Durable Object 的 RPC 不保留錯誤類別，所以把 GameError 包成一般值傳回，再在這裡還原
const unwrap = (outcome) => {
  if (outcome.error) throw new GameError(outcome.error.status, outcome.error.message);
  return outcome.value;
};
async function wrap(task) {
  try {
    return { value: await task() };
  } catch (error) {
    if (error instanceof GameError) return { error: { status: error.status, message: error.message } };
    throw error;
  }
}

function appFor(env) {
  const allowedOrigins = String(env.ALLOWED_ORIGINS ?? '').split(',').map((value) => value.trim()).filter(Boolean);
  return createApp({
    authenticate: authenticatorFor(env),
    allowedOrigins,
    rooms: {
      create: async (gameId, account, character) => unwrap(await roomOf(env, gameId).create(gameId, account, character)),
      join: async (gameId, account, character) => unwrap(await roomOf(env, gameId).join(account, character)),
      socket: (gameId, request) => roomOf(env, gameId).fetch(request),
    },
    directory: {
      gamesOf: (playerId) => directoryOf(env).gamesOf(playerId),
      characterStats: () => directoryOf(env).characterStats(),
    },
  });
}

export default {
  async fetch(request, env) {
    // 只有 wrangler.toml run_worker_first 列出的 /api/* 與 /media/* 會進到這裡，其餘靜態檔由 assets 直接回應
    const { pathname } = new URL(request.url);
    if (pathname.startsWith('/media/')) return withRange(request, await env.ASSETS.fetch(request));
    if (!pathname.startsWith('/api/')) return env.ASSETS.fetch(request);
    return appFor(env)(request);
  },
};

export class GameRoom extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.room = createRoom({
      storage: ctx.storage,
      sockets: () => ctx.getWebSockets().map(wrapSocket),
      authenticate: authenticatorFor(env),
      record: (summary) => directoryOf(env).recordGame(summary),
    });
  }

  create(gameId, account, character) {
    return wrap(() => this.room.create(gameId, account, character));
  }

  join(account, character) {
    return wrap(() => this.room.join(account, character));
  }

  fetch() {
    const { 0: client, 1: server } = new WebSocketPair();
    this.ctx.acceptWebSocket(server);
    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(ws, message) {
    await this.room.message(wrapSocket(ws), typeof message === 'string' ? message : null);
  }

  webSocketClose(ws) {
    try {
      ws.close(1000, 'closed');
    } catch {
      // 已經關閉
    }
  }
}

const wrapSocket = (ws) => ({
  send: (text) => {
    try {
      ws.send(text);
    } catch {
      // 連線已關閉時送不出去，下次連線會收到完整狀態
    }
  },
  close: (code, reason) => ws.close(code, reason),
  attachment: () => ws.deserializeAttachment(),
  attach: (value) => ws.serializeAttachment(value),
});

export class Directory extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.directory = createDirectory(ctx.storage.sql);
  }

  consumeTicket(jti, exp) {
    return this.directory.consumeTicket(jti, exp);
  }

  recordGame(summary) {
    this.directory.recordGame(summary);
  }

  gamesOf(playerId) {
    return this.directory.gamesOf(playerId);
  }

  characterStats() {
    return this.directory.characterStats();
  }
}
