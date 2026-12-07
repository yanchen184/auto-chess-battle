import { defineConfig } from '@playwright/test';
import {
  FAKE_LOBBY_DB, GAME_ORIGIN, GAME_PORT, GAME_STATE_DIR, LOBBY_ORIGIN, LOBBY_PORT, LOBBY_PUBLIC, LOBBY_WORKER_DIR, WORKER_STATE_DIR,
} from './lobbyTarget.mjs';

const lobbyCommand = LOBBY_WORKER_DIR
  ? `node tests/lobby/workerLobby.mjs --dir "${LOBBY_WORKER_DIR}" --state ${WORKER_STATE_DIR} --port ${LOBBY_PORT}`
  : `node tests/lobby/fakeLobby.mjs --public "${LOBBY_PUBLIC}" --db ${FAKE_LOBBY_DB} --port ${LOBBY_PORT} --reset`;

export default defineConfig({
  testDir: '.',
  testMatch: '*.ui.mjs',
  workers: 1,
  reporter: 'list',
  timeout: 600000,
  outputDir: '../../node_modules/.cache/lobby-ui/results',
  use: {
    baseURL: `${GAME_ORIGIN}/`,
    actionTimeout: 30000,
    channel: process.env.CI ? undefined : 'chrome',
    viewport: { width: 1440, height: 900 },
    locale: 'zh-TW',
  },
  webServer: [
    {
      command: lobbyCommand,
      cwd: '../..',
      url: `${LOBBY_ORIGIN}/api/session`,
      timeout: 120000,
      reuseExistingServer: false,
    },
    {
      command: `node tests/lobby/gameWorker.mjs --state ${GAME_STATE_DIR} --port ${GAME_PORT} --lobby ${LOBBY_ORIGIN}`,
      cwd: '../..',
      url: `${GAME_ORIGIN}/`,
      timeout: 300000,
      reuseExistingServer: false,
    },
  ],
});
