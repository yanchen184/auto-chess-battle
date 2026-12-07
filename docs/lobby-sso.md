# 大廳帳號登入（自走棋）

首頁 → 大廳 SDK `session()` / `ticket('auto-chess')` → `autochess.yanchen.app/api/*` 驗 ES256 票證 → 以票證的 `sub`、`name` 建立、加入、出牌、結算。

規格見 `openspec/specs/lobby-account/spec.md`。

## 流程

| 步驟 | 位置 | 內容 |
|---|---|---|
| 1 | `src/services/lobby.js` | 載入 `${LOBBY_ORIGIN}/sdk/yc-game-auth.js`，`session()` 取大廳帳號；未登入時導到大廳 `/login?return=` |
| 2 | `src/services/gameService.js` | 每次呼叫 API 或開 WebSocket 前向大廳取一張新票證 |
| 3 | `server/src/lobbyTicket.js` | 以大廳 JWKS 驗 ES256 簽章與 `iss`、`aud=auto-chess`、`exp`／`iat`（容許 30 秒誤差） |
| 4 | `server/src/directory.js` | `jti` 寫入 `used_tickets`，同一張票證第二次使用回 401「票證已使用過」 |
| 5 | `server/src/api.js`、`room.js` | 玩家 ID = 大廳 `users.id`（`sub`），名稱取自票證（截成 20 字），客戶端送的名稱不採用 |

遊戲內沒有其他登入方式；沒有大廳帳號就不能建立或加入對局。

## 本機驗證範圍（`npm run test:lobby`）

| 項目 | 怎麼驗 | 結果（`docs/screenshots/lobby-sso/roundtrip.json`） |
|---|---|---|
| 登入 | 兩個帳號在大廳註冊，導回遊戲 | 首頁顯示大廳暱稱 |
| 完整對局 | 兩個帳號在畫面上打三回合 | 戰士方 50 HP 勝、法師方 0 HP 敗；`games` 表 `status=finished` |
| 伺服器身分 | 對局結束後讀 `Directory` 與 `GameRoom` | 建立者、對手 ID 等於大廳 `users.id` |
| 非成員 | 第三個帳號開 WebSocket、加入已開始的對局 | WebSocket `auth-failed` 404、關閉碼 4401；加入回 409 |
| 未登入 | 不帶票證建立對局 | 401「請先登入遊戲王大廳」 |
| 錯票 | 別款遊戲的票證、改過簽章、非 JWT 字串、重用 | 皆 401，訊息分別為「票證不是給這款遊戲的」「票證簽章無效」「票證格式錯誤」「票證已使用過」 |
| 出牌保密 | 對手狀態的欄位 | 只含公開欄位，不含對方本回合選牌 |
| 登出 | 按「登出」 | 大廳 session 清除，回到未登入首頁 |

`LOBBY_WORKER_DIR` 指向 game-lobby 時，測試跑的是 game-lobby 的 Worker 本身（`wrangler dev`）；沒設時跑 `tests/lobby/fakeLobby.mjs`，它照 game-lobby 的 API 合約簽票。

## 執行

```
npm ci
LOBBY_WORKER_DIR=<game-lobby 目錄> npm run test:lobby
```

- 大廳在 `localhost:8897`，遊戲 Worker 在 `localhost:5299`（`tests/lobby/gameWorker.mjs` 先以 `REACT_APP_LOBBY_ORIGIN` 重建 `build/`，再 `wrangler dev`）。
- 狀態放在 `node_modules/.cache/lobby-ui/`，每次啟動清空。

## 截圖

| 檔案 | 內容 |
|---|---|
| `01-home-signed-out-1440.png` | 未登入首頁 |
| `02-lobby-register-1440.png` | 大廳註冊頁 |
| `03-home-signed-in-1440.png` | 登入後首頁 |
| `04-waiting-opponent-1440.png` | 建立對局，等待對手 |
| `05-home-signed-in-390.png` | 第二個帳號登入（手機 390） |
| `06-join-390.png` | 加入對局（手機 390） |
| `07-table-1440.png`、`08-table-390.png` | 雙方牌桌 |
| `09-both-confirmed-1440.png` | 雙方確認選牌 |
| `10-finished-win-1440.png`、`11-finished-lose-390.png` | 勝方、敗方結束畫面 |
| `12-records-1440.png` | 紀錄頁 |
| `13-logout-1440.png`、`14-logout-390.png` | 登出後首頁 |
| `d01-db-lobby-users.png` | 大廳 `users` 表（查詢與結果） |
| `d02-db-game-server.png` | 自走棋 Worker 的 `games`、`used_tickets` 與 `GameRoom` 狀態 |

## 限制

- `npm run test:lobby` 需要 game-lobby 原始碼，CI 拿不到，所以沒有放進 `.github/workflows/ci.yml`。
- 票證過期與未來簽發時間只有 `server/test/lobbyTicket.test.js` 覆蓋。
