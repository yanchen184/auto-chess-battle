# lobby-account

## Purpose

自走棋只用遊戲王大廳帳號登入：前端向大廳要短效票證，Worker 驗票後以票證的帳號當玩家身分。依 `src/services/lobby.js`、`src/contexts/GameContext.js`、`src/components/LobbyAccountPanel.js`、`src/components/RequireLobbyPlayer.js`、`src/services/gameService.js`、`server/src/lobbyTicket.js`、`server/src/api.js`、`server/src/directory.js`。

流程：

| 步驟 | 誰 | 做什麼 |
|---|---|---|
| 1 | 前端 | 載入 `<大廳>/sdk/yc-game-auth.js`，`session()` 取得登入中的大廳帳號 `{ id, name }` |
| 2 | 前端 | 每次呼叫 API 或開對局連線前，`ticket('auto-chess')` 取一張新票證 |
| 3 | Worker | 以 `<大廳>/.well-known/jwks.json` 驗 ES256 簽章與 `iss`、`aud`、`exp`、`iat`、`sub`、`jti` |
| 4 | Worker | 在 Directory 的 `used_tickets` 記下 `jti`；已記過的回 401「票證已使用過」 |
| 5 | Worker | 以 `sub` 當玩家 ID、票證暱稱（依字元截到 20 字）當玩家名稱 |

大廳網址：前端讀 `REACT_APP_LOBBY_ORIGIN`，Worker 讀 `LOBBY_ORIGIN`；正式都是 `https://game.yanchen.app`。票證的 `aud` 是大廳 `src/games.json` 的遊戲 id `auto-chess`。

## Requirements

### Requirement: 大廳帳號登入
已登入大廳的玩家開啟遊戲 SHALL 直接以大廳暱稱進入；沒有其他登入方式。

#### Scenario: 已登入大廳（LOBBY-01）
- **WHEN** 玩家已登入大廳時開啟首頁
- **THEN** 顯示大廳暱稱，可建立遊戲

#### Scenario: 未登入大廳（LOBBY-02）
- **WHEN** 玩家沒有登入大廳
- **THEN** 只顯示「登入遊戲王大廳」，按下後轉到大廳登入頁並帶上目前網址

#### Scenario: 連不到大廳（LOBBY-03）
- **WHEN** 載入大廳 SDK 或 `session()` 失敗
- **THEN** 顯示連不到大廳的提示與重試按鈕

#### Scenario: 未登入開啟內頁（LOBBY-04）
- **WHEN** 未登入時開啟選角、對局或紀錄頁
- **THEN** 只顯示大廳帳號面板

### Requirement: 票證驗證
Worker SHALL 拒絕簽章、簽發者、對象、時間、帳號或 jti 不符的票證，以及用過的票證，回 401 與原因。

#### Scenario: 錯誤票證（lobbyTicket.test.js、api.test.js、roundtrip.ui.mjs）
- **WHEN** 送出給別款遊戲的票證、改過內容的票證、不是 JWT 的字串、已用過的票證
- **THEN** 分別回「票證不是給這款遊戲的」「票證簽章無效」「票證格式錯誤」「票證已使用過」，HTTP 401

#### Scenario: 其他無效票證（lobbyTicket.test.js）
- **WHEN** 演算法不是 ES256、簽發者不符、過期、簽發時間在未來、缺帳號、缺 jti、找不到公鑰
- **THEN** 拒絕

### Requirement: 伺服器採用票證身分
建立與加入對局時，伺服器 SHALL 用票證的 `sub` 與暱稱，忽略請求內容裡的名稱或帳號。

#### Scenario: 冒名（api.test.js、roundtrip.ui.mjs）
- **WHEN** 建立對局的請求內容帶別的名稱
- **THEN** Directory 的 `creator_id` 等於大廳 `users.id`，`creator_name` 是大廳暱稱

### Requirement: 登出
登出 SHALL 一併登出大廳；大廳登出失敗只記警告，遊戲仍登出。

#### Scenario: 登出（LOBBY-05、roundtrip.ui.mjs）
- **WHEN** 玩家按「登出」
- **THEN** 回到未登入的首頁，大廳 `/api/session` 的 `user` 為 null

#### Scenario: 大廳登出失敗（LOBBY-06）
- **WHEN** 大廳登出呼叫失敗
- **THEN** 記錄警告「大廳登出失敗，仍登出本遊戲」，遊戲仍登出

#### Scenario: 再次登入（roundtrip.ui.mjs）
- **WHEN** 玩家登出後再從大廳登入
- **THEN** 回到同一個玩家 ID

## Evidence and limits

| 需求 | 測試檔 | 狀態 |
|---|---|---|
| 大廳帳號登入、登出 | `src/__tests__/playerFlow.test.js` LOBBY-01～06 | 通過 |
| 票證驗證 | `server/test/lobbyTicket.test.js`、`server/test/api.test.js` | 通過 |
| 用過的票證 | `server/test/directory.test.js`、`server/test/api.test.js` | 通過 |
| 從大廳登入、兩人打完一場、錯票、登出、再登入，DB 查詢 | `tests/lobby/roundtrip.ui.mjs`（本機 game-lobby Worker 與自走棋 Worker） | 通過 |

- `npm run test:lobby` 設定 `LOBBY_WORKER_DIR` 時用 game-lobby repo 的 Worker（wrangler dev），沒設定時用 `tests/lobby/fakeLobby.mjs`。
- 本機大廳只把登入後導回同源或 `games.json` 裡的 https 遊戲網址，所以本機測試登入後會停在大廳首頁，再由測試開回遊戲。
- 正式環境驗收結果記在 `docs/lobby-sso.md`。
