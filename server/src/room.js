/**
 * 一局對局的伺服器端：保存對局與雙方出牌，處理 WebSocket 指令，並把各自看得到的畫面推給每個連線。
 * 連線的第一則訊息必須是 { type: 'auth', ticket }；驗票通過且是這局的成員後才收得到對局。
 * 出牌只推給本人；對手只看到 isReady。
 */
import { GameError, createGame, executeRound, joinGame, requireMember, submitCards, summarize } from './game.js';

const GAME_KEY = 'game';
const SECRETS_KEY = 'secrets';
const MAX_MESSAGE_BYTES = 2048;

const viewFor = (game, secrets, playerId) => ({
  type: 'state',
  game,
  ownSelection: secrets[playerId] ?? null,
});

const errorStatus = (error) => (error instanceof GameError ? error.status : 500);
const errorMessage = (error) => (error instanceof GameError ? error.message : '伺服器暫時無法處理，請稍後再試');

/**
 * storage：get(key)／put(key, value)。sockets()：目前所有連線，每個連線有 send(text)、close(code, reason)、
 * attachment()（驗票後的 { playerId }，未驗票為 null）與 attach(value)。
 * authenticate(ticket) 回傳 { id, name }；record(summary) 更新對局索引。
 */
export function createRoom({ storage, sockets, authenticate, record, now = () => Date.now() }) {
  let cache = null;
  let queue = Promise.resolve();

  /** 讀改寫依序執行，同一時間只處理一個操作。 */
  const serial = (task) => {
    const run = queue.then(task, task);
    queue = run.catch(() => {});
    return run;
  };

  async function load() {
    cache ??= { game: (await storage.get(GAME_KEY)) ?? null, secrets: (await storage.get(SECRETS_KEY)) ?? {} };
    return cache;
  }

  async function save(game, secrets) {
    await storage.put(GAME_KEY, game);
    await storage.put(SECRETS_KEY, secrets);
    cache = { game, secrets };
  }

  function broadcast() {
    const { game, secrets } = cache;
    for (const socket of sockets()) {
      const playerId = socket.attachment()?.playerId;
      if (playerId && game.players[playerId]) socket.send(JSON.stringify(viewFor(game, secrets, playerId)));
    }
  }

  async function create(gameId, account, character) {
    const { game } = await load();
    if (game) throw new GameError(409, '遊戲 ID 重複，請再建立一次');
    const created = createGame(gameId, account, character, now());
    await save(created, {});
    await record(summarize(created));
    return { gameId };
  }

  async function join(account, character) {
    const { game, secrets } = await load();
    const result = joinGame(game, account, character, now());
    if (!result.rejoined) {
      await save(result.game, secrets);
      await record(summarize(result.game));
      broadcast();
    }
    return { gameId: result.game.id, rejoined: result.rejoined };
  }

  async function authSocket(socket, ticket) {
    const account = await authenticate(ticket);
    const { game, secrets } = await load();
    requireMember(game, account.id);
    socket.attach({ playerId: account.id });
    socket.send(JSON.stringify({ type: 'welcome', playerId: account.id }));
    socket.send(JSON.stringify(viewFor(game, secrets, account.id)));
  }

  async function command(playerId, message) {
    const { game, secrets } = await load();
    if (message.type === 'submit') {
      const next = submitCards(game, secrets, playerId, message.cardIds, now());
      await save(next.game, next.secrets);
      broadcast();
      return { round: game.currentRound };
    }
    if (message.type === 'execute') {
      const outcome = executeRound(game, secrets, playerId, now());
      await save(outcome.state, {});
      if (outcome.isGameOver) await record(summarize(outcome.state));
      broadcast();
      return { round: outcome.round, isGameOver: outcome.isGameOver, winner: outcome.winner };
    }
    throw new GameError(400, '不認得的指令');
  }

  /** 處理一則 WebSocket 訊息；回覆帶上用戶端給的 requestId。 */
  async function message(socket, raw) {
    let parsed;
    try {
      if (typeof raw !== 'string' || raw.length > MAX_MESSAGE_BYTES) throw new Error('bad size');
      parsed = JSON.parse(raw);
      if (parsed === null || typeof parsed !== 'object') throw new Error('not an object');
    } catch {
      socket.send(JSON.stringify({ type: 'error', message: '訊息格式錯誤' }));
      return;
    }

    const playerId = socket.attachment()?.playerId;
    if (!playerId) {
      if (parsed.type !== 'auth') {
        socket.close(4401, 'auth required');
        return;
      }
      try {
        await authSocket(socket, parsed.ticket);
      } catch (error) {
        if (errorStatus(error) === 500) console.error('對局連線驗證錯誤', error);
        socket.send(JSON.stringify({ type: 'auth-failed', status: errorStatus(error), message: errorMessage(error) }));
        socket.close(4401, 'auth failed');
      }
      return;
    }

    const requestId = typeof parsed.requestId === 'string' ? parsed.requestId.slice(0, 64) : null;
    try {
      const result = await command(playerId, parsed);
      socket.send(JSON.stringify({ type: 'result', requestId, ok: true, result }));
    } catch (error) {
      if (errorStatus(error) === 500) console.error('對局指令錯誤', error);
      socket.send(JSON.stringify({ type: 'result', requestId, ok: false, status: errorStatus(error), message: errorMessage(error) }));
    }
  }

  return {
    create: (gameId, account, character) => serial(() => create(gameId, account, character)),
    join: (account, character) => serial(() => join(account, character)),
    message: (socket, raw) => serial(() => message(socket, raw)),
  };
}
