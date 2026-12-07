import { defineConfig } from '@playwright/test';
import { FAKE_LOBBY_DB, GAME_ORIGIN, GAME_PORT, LOBBY_ORIGIN, LOBBY_PORT, LOBBY_PUBLIC } from './lobbyTarget.mjs';

export default defineConfig({
  testDir: '.',
  testMatch: '*.ui.mjs',
  workers: 1,
  reporter: 'list',
  timeout: 1800000,
  outputDir: '../../node_modules/.cache/lobby-ui/results',
  use: {
    baseURL: `${GAME_ORIGIN}/`,
    actionTimeout: 30000,
    // CI 用 Playwright 內建的 Chromium，本機用已安裝的 Chrome
    channel: process.env.CI ? undefined : 'chrome',
    viewport: { width: 1280, height: 860 },
    locale: 'zh-TW',
  },
  webServer: [
    {
      command: `node tests/lobby/fakeLobby.mjs --public "${LOBBY_PUBLIC}" --db ${FAKE_LOBBY_DB} --port ${LOBBY_PORT} --reset`,
      cwd: '../..',
      url: `${LOBBY_ORIGIN}/api/session`,
      reuseExistingServer: false,
    },
    {
      command: 'npx react-scripts start',
      cwd: '../..',
      url: `${GAME_ORIGIN}/`,
      reuseExistingServer: false,
      timeout: 240000,
      env: {
        BROWSER: 'none',
        PORT: String(GAME_PORT),
        // package.json 的 homepage 會讓開發伺服器掛在 /auto-chess-battle/；實測改掛在根目錄
        PUBLIC_URL: '/',
        REACT_APP_FIREBASE_EMULATOR: 'true',
        REACT_APP_LOBBY_ORIGIN: LOBBY_ORIGIN,
      },
    },
  ],
});
