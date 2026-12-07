# lobby-account

## Purpose

用遊戲王大廳帳號登入自走棋：遊戲向大廳要短效票證，Cloud Function `lobbyLogin` 驗票後換成 Firebase 自訂 token。依 `functions/lobby/lobbyAuth.js`、`functions/lobby/lobbyLogin.js`、`functions/index.js`、`src/services/lobby.js`、`src/contexts/GameContext.js`、`src/components/LobbyAccountPanel.js`、`src/pages/Home.js`。

流程：

| 步驟 | 誰 | 做什麼 |
|---|---|---|
| 1 | 首頁 | 載入 `<大廳>/sdk/yc-game-auth.js`，`session()` 判斷是否已登入大廳 |
| 2 | 首頁 | `ticket('auto-chess')` 取得 ES256 票證 |
| 3 | `lobbyLogin` | 以 `<大廳>/.well-known/jwks.json` 驗簽與 `iss`、`aud`、`exp`、`iat`、`sub` |
| 4 | `lobbyLogin` | 建立或更新 uid `lobby-<sub>`，回傳帶 `{ lobby: true, lobbyName }` 的自訂 token |
| 5 | 首頁 | `signInWithCustomToken`，之後建立、加入、出牌、結算都用這個 uid |

大廳網址：前端讀 `REACT_APP_LOBBY_ORIGIN`，函式讀 `LOBBY_ORIGIN`；都沒設定時是 `https://game.yanchen.app`。票證的 `aud` 是大廳 `src/games.json` 的遊戲 id `auto-chess`。

## Requirements

### Requirement: 大廳帳號登入

已登入大廳的玩家 SHALL 能一鍵以大廳帳號進入，Firebase uid 為 `lobby-<大廳帳號 id>`，玩家名稱為大廳暱稱且不可修改。

#### Scenario: 一鍵進入（LOBBY-01）

- **WHEN** 玩家在大廳註冊或登入後回到首頁，按「以大廳帳號「<暱稱>」進入」
- **THEN** 首頁顯示「大廳帳號」標籤與暱稱，「玩家名稱（使用大廳暱稱）」欄位填入暱稱且停用；Auth 帳號 uid 為 `lobby-<大廳 users.id>`，顯示名稱等於大廳暱稱

#### Scenario: 未登入大廳（LOBBY-02）

- **WHEN** 玩家沒有登入大廳時開啟首頁
- **THEN** 顯示「登入遊戲王大廳」，按下後轉到大廳登入頁；原本輸入名稱的訪客流程仍可使用

#### Scenario: 連不到大廳（LOBBY-03）

- **WHEN** 載入大廳 SDK 或 `session()` 失敗
- **THEN** 顯示連不到大廳的提示，玩家名稱欄位可輸入，訪客流程不受影響

#### Scenario: 再次登入（LOBBY-07）

- **WHEN** 玩家登出後再從大廳登入
- **THEN** 回到同一個 uid

### Requirement: 票證驗證

`lobbyLogin` SHALL 拒絕簽章、簽發者、對象、時間或帳號不符的票證，並把原因回給畫面。

#### Scenario: 錯誤票證（LOBBY-04）

- **WHEN** 首頁送出給別款遊戲的票證、改過帳號的票證、不是 JWT 的字串
- **THEN** 分別回「票證不是給這款遊戲的」「票證簽章無效」「票證格式錯誤」，畫面顯示原因並維持未登入；之後用正確票證可以進入

#### Scenario: 其他無效票證（LOBBY-08）

- **WHEN** 票證缺少、過期、簽發時間在未來、簽發者不符、演算法不是 ES256、找不到公鑰、缺帳號或帳號含 `[A-Za-z0-9-]` 以外的字元
- **THEN** 拒絕，回應 `unauthenticated`

#### Scenario: email（LOBBY-09）

- **WHEN** 票證帶 email
- **THEN** 只有 `email_verified` 為 `true` 時寫入 Auth 帳號；該 email 已被其他帳號使用時改建無 email 的帳號

### Requirement: 伺服器採用大廳暱稱

大廳帳號呼叫 `createGame`、`joinGame` 時，伺服器 SHALL 用 token 的 `lobbyName` 當玩家名稱（超過名稱上限時依字元截斷），忽略客戶端送來的名稱；其他登入方式沿用客戶端名稱。

#### Scenario: 冒名（LOBBY-10）

- **WHEN** 大廳帳號建立對局送「冒充別人」，另一個大廳帳號加入時在畫面輸入「冒名者」
- **THEN** Realtime Database 與 Firestore 的玩家名稱都是兩人的大廳暱稱

### Requirement: 大廳帳號的權限

大廳帳號 SHALL 與其他登入者受相同的資料庫規則與函式檢查。

#### Scenario: 非成員（LOBBY-11）

- **WHEN** 不在對局裡的大廳帳號呼叫 `submitCards`、`executeRound` 或讀對局；未登入呼叫 `submitCards`
- **THEN** callable 回 `NOT_FOUND`，讀取回 401；未登入回 `UNAUTHENTICATED`；對局不變

#### Scenario: 成員（LOBBY-12）

- **WHEN** 對局中的大廳帳號讀自己的出牌與所在對局、讀對手出牌、未登入讀對局、寫對局狀態、寫自己的名字、直接寫自己的出牌、同回合再次確認選牌
- **THEN** 只有前兩項讀取成功；其他讀寫回 401；再次確認回 `FAILED_PRECONDITION`「本回合已確認選牌」

#### Scenario: 完整對局（LOBBY-13）

- **WHEN** 兩個大廳帳號在畫面上選角、選牌、執行回合直到一方生命歸零
- **THEN** 勝方看到「勝利！」、敗方看到「失敗！」；Realtime Database 為 finished，`gameSecrets` 已清空；Firestore `games` 為 finished、`game_moves` 每回合 1 筆、`game_history` 1 筆

### Requirement: 登出

大廳帳號登出時 SHALL 一併登出大廳並清掉本機資料；大廳登出失敗只記警告，遊戲仍登出。

#### Scenario: 登出（LOBBY-05）

- **WHEN** 大廳帳號按「登出」
- **THEN** 回到未登入大廳的首頁，大廳 `/api/session` 的 `user` 為 null，`localStorage.gameUser` 清除，重新整理後玩家名稱欄位可輸入

#### Scenario: 大廳登出失敗（LOBBY-06）

- **WHEN** 大廳登出呼叫失敗
- **THEN** 記錄警告「大廳登出失敗，仍登出本遊戲」，遊戲仍登出

## Evidence and limits

| 需求 | 條件 | 測試檔 | 測試名稱 | 狀態 |
|---|---|---|---|---|
| 大廳帳號登入 | LOBBY-01、02、03 | `src/__tests__/playerFlow.test.js` | LOBBY-01、LOBBY-02、LOBBY-03 | 通過 |
| 大廳帳號登入 | LOBBY-01、02、07 | `tests/lobby/roundtrip.ui.mjs` | 大廳帳號登入、伺服器身分權限、完整對局、錯票與登出 | 通過（測試大廳） |
| 票證驗證 | LOBBY-04 | `tests/lobby/roundtrip.ui.mjs`、`src/__tests__/playerFlow.test.js` | 同上；LOBBY-04 | 通過 |
| 票證驗證 | LOBBY-08 | `functions/test/lobbyLogin.test.js`、`src/__tests__/onlineMatch.emulator.test.js` | 過期票證：拒絕；簽發時間在未來：拒絕；演算法不是 ES256：拒絕 等；ONLINE-24 | 通過 |
| 票證驗證 | LOBBY-09 | `functions/test/lobbyLogin.test.js` | 票證 email_verified 為 true：寫入 email 並標記已驗證；已驗證的 email 已被其他帳號使用：改建無 email 的大廳帳號 | 通過 |
| 伺服器採用大廳暱稱 | LOBBY-10 | `tests/lobby/roundtrip.ui.mjs`、`src/__tests__/onlineMatch.emulator.test.js`、`functions/test/lobbyLogin.test.js` | 同上；ONLINE-22；playerNameFor、lobbyPlayerName | 通過 |
| 大廳帳號的權限 | LOBBY-11 | `tests/lobby/roundtrip.ui.mjs`、`src/__tests__/onlineMatch.emulator.test.js` | 同上；ONLINE-23 | 通過 |
| 大廳帳號的權限 | LOBBY-12、13 | `tests/lobby/roundtrip.ui.mjs` | 同上 | 通過（測試大廳） |
| 登出 | LOBBY-05 | `tests/lobby/roundtrip.ui.mjs`、`src/__tests__/playerFlow.test.js` | 同上；LOBBY-05 | 通過 |
| 登出 | LOBBY-06 | `src/__tests__/playerFlow.test.js` | LOBBY-06 | 通過 |

- `tests/lobby/roundtrip.ui.mjs` 用 `tests/lobby/fakeLobby.mjs` 這個測試大廳：照 game-lobby 的 API 合約簽 ES256 票證，登入頁與 SDK 讀 game-lobby 的 `public/`（路徑由 `LOBBY_PUBLIC` 指定）。沒有對正式大廳或 game-lobby 本身的 Worker 跑過，也不在 CI。
- 執行：`npm run test:lobby`。函式在模擬器讀 `functions/.env.demo-auto-chess` 的 `LOBBY_ORIGIN=http://localhost:8797`。
- `lobby` 與 `lobbyName` 只在 ID token 內，不存進 Auth 使用者記錄。
- 正式專案沒有部署 `lobbyLogin`。大廳 `src/games.json` 已有 `auto-chess`，所以 `/api/ticket?aud=auto-chess` 會簽票；該筆仍是 `status: preparing`、沒有 `url`。
- 遊戲目前部署在 `https://yanchen184.github.io/auto-chess-battle`，不在大廳 `validate.js` 信任的 `*.yanchen.app`，正式上線前要換網域。
