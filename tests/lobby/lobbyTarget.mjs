/**
 * 大廳整合實測的固定位置：測試大廳（tests/lobby/fakeLobby.mjs）在 localhost:8797，
 * 所以 functions/.env.demo-auto-chess 的 LOBBY_ORIGIN 是 http://localhost:8797。
 * 登入頁與 SDK 讀 game-lobby 的 public/，位置由 LOBBY_PUBLIC 指定。
 */
export const LOBBY_PORT = 8797;
export const LOBBY_ORIGIN = `http://localhost:${LOBBY_PORT}`;
export const LOBBY_PUBLIC = process.env.LOBBY_PUBLIC || 'C:/Users/user/workspace/game-lobby/public';
export const FAKE_LOBBY_DB = 'node_modules/.cache/lobby-ui/fake-lobby.sqlite';
export const GAME_PORT = 5299;
export const GAME_ORIGIN = `http://localhost:${GAME_PORT}`;
export const SCREENSHOT_DIR = 'docs/screenshots/lobby-sso';
