import { getCardById } from '../models/cards';
import { getCharacterById } from '../models/characters';
import { lobbyTicket } from './lobby';

export {
  calculateAttackEffect,
  checkGameOver,
  isValidMove,
  validateSelection
} from './roundEngine';

/**
 * 對局伺服器在 server/（Cloudflare Worker）。建立、加入、選牌與結算都由伺服器執行；
 * 每個請求帶一張新的大廳票證，玩家身分與名稱取自票證。
 */
export const GAME_API = String(process.env.REACT_APP_GAME_API ?? '').trim().replace(/\/+$/, '');

export class GameApiError extends Error {
  constructor(status, message) {
    super(message);
    this.name = 'GameApiError';
    this.status = status;
  }
}

async function call(path, { method = 'GET', body } = {}) {
  const headers = { authorization: `Bearer ${await lobbyTicket()}` };
  if (body !== undefined) headers['content-type'] = 'application/json';
  const response = await fetch(`${GAME_API}${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new GameApiError(response.status, data.error ?? `伺服器回應 ${response.status}`);
  return data;
}

export const createGame = ({ creatorCharacter }) => call('/api/games', { method: 'POST', body: { character: creatorCharacter } });

// 同一位對手重複加入時視為重新連線
export const joinGame = (gameId, { playerCharacter }) =>
  call(`/api/games/${encodeURIComponent(gameId)}/join`, { method: 'POST', body: { character: playerCharacter } });

export const getMyGames = async () => (await call('/api/me/games')).games;

export const getCharacterStats = async () => (await call('/api/stats')).stats;

export function socketUrl(gameId, base = GAME_API, location = window.location) {
  const url = new URL(`${base}/api/games/${encodeURIComponent(gameId)}/socket`, location.href);
  url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
  return url.toString();
}

const RECONNECT_DELAYS_MS = [500, 1000, 2000, 5000];

/**
 * 連上一局對局。onState({ game, ownSelection }) 收到伺服器推送的畫面；onError(error) 收到驗票失敗或連線錯誤。
 * 回傳 { submit(cardIds), execute(), close() }；submit 與 execute 回傳 Promise，伺服器拒絕時以 GameApiError reject。
 * 連線中斷會用新票證重連；驗票失敗不重連。
 */
export function connectGame(gameId, { onState, onError, createSocket = (url) => new WebSocket(url) }) {
  const pending = new Map();
  let socket = null;
  let closed = false;
  let attempt = 0;
  let nextRequestId = 0;
  let reconnectTimer = null;

  const rejectPending = (error) => {
    pending.forEach(({ reject }) => reject(error));
    pending.clear();
  };

  const scheduleReconnect = () => {
    if (closed) return;
    const delay = RECONNECT_DELAYS_MS[Math.min(attempt, RECONNECT_DELAYS_MS.length - 1)];
    attempt += 1;
    reconnectTimer = setTimeout(open, delay);
  };

  function handle(message) {
    if (message.type === 'welcome') attempt = 0;
    else if (message.type === 'state') onState({ game: message.game, ownSelection: message.ownSelection ?? null });
    else if (message.type === 'result') {
      const request = pending.get(message.requestId);
      if (!request) return;
      pending.delete(message.requestId);
      if (message.ok) request.resolve(message.result);
      else request.reject(new GameApiError(message.status, message.message));
    } else if (message.type === 'auth-failed') {
      closed = true;
      onError(new GameApiError(message.status, message.message));
    } else if (message.type === 'error') onError(new GameApiError(400, message.message));
  }

  async function open() {
    let ticket;
    try {
      ticket = await lobbyTicket();
    } catch (error) {
      onError(error);
      scheduleReconnect();
      return;
    }
    if (closed) return;
    const ws = createSocket(socketUrl(gameId));
    socket = ws;
    ws.onopen = () => ws.send(JSON.stringify({ type: 'auth', ticket }));
    ws.onmessage = (event) => {
      try {
        handle(JSON.parse(event.data));
      } catch (error) {
        onError(error);
      }
    };
    ws.onclose = () => {
      if (socket !== ws) return;
      socket = null;
      rejectPending(new GameApiError(503, '與對局伺服器的連線中斷，請再試一次'));
      scheduleReconnect();
    };
  }

  function send(body) {
    if (!socket || socket.readyState !== 1) return Promise.reject(new GameApiError(503, '尚未連上對局伺服器，請稍候再試'));
    nextRequestId += 1;
    const requestId = String(nextRequestId);
    return new Promise((resolve, reject) => {
      pending.set(requestId, { resolve, reject });
      socket.send(JSON.stringify({ ...body, requestId }));
    });
  }

  open();

  return {
    submit: (cardIds) => send({ type: 'submit', cardIds }),
    execute: () => send({ type: 'execute' }),
    close() {
      closed = true;
      clearTimeout(reconnectTimer);
      rejectPending(new GameApiError(499, '已離開對局'));
      socket?.close(1000, 'leave');
      socket = null;
    }
  };
}

export const drawCardsForPlayer = (playerCharacterId, count = 10) => {
  const character = getCharacterById(playerCharacterId);
  if (!character) {
    throw new Error('找不到角色資料');
  }
  const shuffledCardPool = [...character.cardPool].sort(() => 0.5 - Math.random());
  return shuffledCardPool
    .slice(0, Math.min(count, character.cardPool.length))
    .map((cardId) => getCardById(cardId))
    .filter(Boolean);
};
