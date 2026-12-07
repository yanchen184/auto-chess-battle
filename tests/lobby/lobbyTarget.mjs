/**
 * 大廳整合實測的固定位置。
 * 設了 LOBBY_WORKER_DIR 時跑 game-lobby 的 Worker 本身（wrangler dev），否則跑測試大廳 tests/lobby/fakeLobby.mjs，
 * 它的登入頁與 SDK 讀 LOBBY_PUBLIC 指定的 game-lobby public/。
 * 遊戲由 server/ 的 Worker（wrangler dev）提供 build/ 與 /api/*，狀態放在 GAME_STATE_DIR。
 */
export const LOBBY_PORT = 8897;
export const LOBBY_ORIGIN = `http://localhost:${LOBBY_PORT}`;
export const LOBBY_WORKER_DIR = process.env.LOBBY_WORKER_DIR || '';
export const LOBBY_KIND = LOBBY_WORKER_DIR ? 'worker' : 'fake';
export const LOBBY_PUBLIC = process.env.LOBBY_PUBLIC || 'C:/Users/user/workspace/game-lobby/public';
export const FAKE_LOBBY_DB = 'node_modules/.cache/lobby-ui/fake-lobby.sqlite';
export const WORKER_STATE_DIR = 'node_modules/.cache/lobby-ui/worker-state';
export const GAME_STATE_DIR = 'node_modules/.cache/lobby-ui/game-state';
export const GAME_PORT = 5299;
export const GAME_ORIGIN = `http://localhost:${GAME_PORT}`;
export const SCREENSHOT_DIR = 'docs/screenshots/lobby-sso';
