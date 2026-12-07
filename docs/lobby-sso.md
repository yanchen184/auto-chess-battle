# 大廳帳號登入（自走棋）

首頁 → 大廳 SDK `session()` / `ticket('auto-chess')` → Cloud Function `lobbyLogin` 驗 ES256 票證 → Firebase 自訂 token（uid `lobby-<sub>`）→ 建立、加入、出牌、結算。

規格見 `openspec/specs/lobby-account/spec.md`。

## 驗證範圍

| 項目 | 怎麼驗 | 結果 |
|---|---|---|
| 登入 | `tests/lobby/roundtrip.ui.mjs`：兩個帳號在測試大廳註冊，回首頁一鍵進入 | uid 為 `lobby-<大廳 users.id>`，名稱欄位鎖定為大廳暱稱 |
| 伺服器身分 | 加入者在畫面輸入「冒名者」；ONLINE-22 送長名稱 | 資料庫存的是大廳暱稱；長名稱截成 20 字 |
| 權限 | 非成員大廳帳號呼叫 `submitCards`、`executeRound`、讀對局；成員讀寫各路徑；ONLINE-23 | 非成員 `NOT_FOUND`、讀取 401；未登入 `UNAUTHENTICATED`；成員只能讀自己的出牌與所在對局；重複確認 `FAILED_PRECONDITION` |
| 完整對局 | 兩個大廳帳號在畫面上打三回合 | 戰士方 50 HP 勝、法師方 0 HP 敗；Firestore `game_moves` 3 筆、`game_history` 1 筆 |
| 錯票 | 給 `love-letter` 的票證、改過 `sub` 的票證、非 JWT 字串；ONLINE-24；`functions/test/lobbyLogin.test.js` | 畫面顯示原因並維持未登入，之後正確票證可進入 |
| 登出 | 按「登出」後查大廳 `/api/session`、`localStorage`，再登入 | 大廳 session 清除；再登入回到同一個 uid |

測試大廳 `tests/lobby/fakeLobby.mjs` 照 game-lobby 的 API 合約簽票，登入頁與 SDK 直接讀 game-lobby 的 `public/`。這不是 game-lobby 的 Worker 本身。

## 原有帳號與成果

- 訪客（匿名登入、手動輸入名稱）流程不變；大廳連不到時首頁照舊可輸入名稱（LOBBY-03）。
- 非大廳帳號呼叫 `createGame`、`joinGame` 仍用客戶端送的名稱（`playerNameFor`）。
- 資料庫規則沒有改；大廳帳號走同一套規則。
- 沒有動 Firestore 既有資料，所有測試都在 `demo-auto-chess` 模擬器專案。

## 正式部署缺口

1. **Firebase 方案**：Cloud Functions 需要 Blaze 方案。正式專案是 `j70717-3800e`（`src/firebase/config.js`），本次沒有查它的方案、也沒有部署。
2. **IAM**：`lobbyLogin` 呼叫 `createCustomToken`，Functions 的服務帳號需要「Service Account Token Creator」角色。
3. **部署函式**：`lobbyLogin`、`createGame`、`joinGame`、`submitCards`、`executeRound`。`LOBBY_ORIGIN` 沒設定時是 `https://game.yanchen.app`。
4. **遊戲網域**：遊戲目前在 `https://yanchen184.github.io/auto-chess-battle`。大廳 CORS（`isAllowedOrigin`）與 `safeReturnUrl` 只接受 `yanchen.app` 與 `*.yanchen.app`，要先把遊戲搬到 `*.yanchen.app`，否則 `session()`、`ticket()` 與登入後導回都會被擋。
5. **前端大廳網址**：`REACT_APP_LOBBY_ORIGIN` 沒設定時是 `https://game.yanchen.app`。
6. **大廳 `src/games.json`**：`auto-chess` 已存在，所以 `/api/ticket?aud=auto-chess` 會簽票；但仍是 `status: preparing`、沒有 `url`。要在 game-lobby 補上網址並改成上線狀態，本 PR 不改 game-lobby。
7. **CI**：`npm run test:lobby` 需要 game-lobby 的 `public/`，CI 拿不到（要 deploy key，屬於憑證決定），所以這支 UI 測試沒有放進 `.github/workflows/ci.yml`。CI 跑函式單元測試、CRA 單元測試與模擬器測試。
8. **game-lobby 本機 Worker**：本機 game-lobby 的 `src/crypto.js` 被 Microsoft Defender 移除（`Trojan:Script/ObfusScript.A!ml`），無法在本機跑 game-lobby 的 Worker，所以沒有對真正的大廳程式跑過。
9. **`email_verified`**：`lobbyLogin` 只在票證帶 `email_verified: true` 時寫入 email。目前大廳票證沒有這個欄位，所以正式環境建立的大廳帳號不會帶 email。
10. **過期與未來簽發時間**：只有 `functions/test/lobbyLogin.test.js` 的單元測試覆蓋，UI 測試沒有等票證過期。

## 執行

```powershell
npm ci
npm --prefix functions ci
$env:LOBBY_PUBLIC = 'C:/Users/user/workspace/game-lobby/public'   # game-lobby 的 public/
npm run test:lobby
```

- 起 Auth、Firestore、Realtime Database、Functions 模擬器（專案 `demo-auto-chess`），再起測試大廳 `localhost:8797` 與遊戲 `localhost:5299`。
- 函式讀 `functions/.env.demo-auto-chess` 的 `LOBBY_ORIGIN=http://localhost:8797`。
- 截圖寫到 `docs/screenshots/lobby-sso/`，各步結果寫到 `roundtrip.json`。

其他測試：

```powershell
npm --prefix functions test                 # lobbyLogin 單元測試
$env:CI = 'true'; npm test -- --watchAll=false   # LOBBY-01..06
npm run test:emulator                        # ONLINE-22..24
```

## 截圖

| 檔案 | 內容 |
|---|---|
| `01-home-signed-out.png` | 未登入大廳的首頁，顯示「登入遊戲王大廳」 |
| `02-lobby-register.png` | 測試大廳註冊頁（game-lobby 的 `public/`） |
| `03-lobby-enter-button.png` | 回到首頁，「以大廳帳號「大廳阿明」進入」 |
| `04-lobby-player.png` | 進入後顯示大廳帳號標籤，名稱欄位鎖定 |
| `05-waiting-opponent.png` | 大廳阿明建立對局，等待對手 |
| `06-join-as-impostor-name.png` | 大廳小花加入前在畫面輸入「冒名者」 |
| `07-table-ming.png` | 大廳阿明的牌桌 |
| `08-table-hua.png` | 大廳小花的牌桌 |
| `09-both-confirmed.png` | 雙方確認選牌 |
| `10-finished-ming-win.png` | 大廳阿明勝利 |
| `11-finished-hua-lose.png` | 大廳小花失敗 |
| `12-wrong-ticket-audience.png` | 給別款遊戲的票證被拒 |
| `13-wrong-ticket-forged.png` | 改過帳號的票證被拒 |
| `14-wrong-ticket-garbage.png` | 非 JWT 字串被拒 |
| `15-real-ticket-after-wrong.png` | 錯票之後用正確票證進入 |
| `16-logout.png` | 登出後回到未登入大廳的首頁 |
| `17-relogin-same-uid.png` | 再次登入回到同一個 uid |
| `d01-db-lobby-users.png` | 測試大廳 `users` 表（查詢與結果） |
| `d02-db-auth-accounts.png` | Auth 模擬器帳號：`lobby-` 帳號與 ID token claims |
| `d03-db-rtdb-game.png` | Realtime Database 對局與 `gameSecrets` |
| `d04-db-firestore.png` | Firestore `games`、`game_moves`、`game_history` |
