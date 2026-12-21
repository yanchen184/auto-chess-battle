# 自走棋對戰遊戲

> 已停止維護（2026-12-21）。網站已撤下、repo 已封存。
>
> | 資源 | 狀態 |
> |------|------|
> | Worker `auto-chess` | 保留（`workers_dev = false`） |
> | 自訂網域 `autochess.yanchen.app` | 已移除 |
> | Durable Objects `auto-chess_GameRoom`、`auto-chess_Directory` | 保留，資料未刪 |
> | GitHub Actions（CI、Deploy） | 已停用（`gh workflow disable`）；repo 沒有 `CLOUDFLARE_API_TOKEN` secret，Deploy 本來就只建置不部署 |
>
> 恢復：`gh repo unarchive yanchen184/auto-chess-battle --yes`，再於 repo 根目錄 `npm ci && (cd server && npm ci) && npm run deploy`（`server/wrangler.toml` 的 custom domain 會重新綁上 `autochess.yanchen.app`）。

雙人線上自走棋。用遊戲王大廳帳號登入，對局由 Cloudflare Worker 判定。

瀏覽器 →（大廳 SDK 取票證）→ `autochess.yanchen.app/api/*`（Worker 驗票）→ Durable Object `GameRoom`（對局）／`Directory`（用過的票證、對局目錄）

## 遊戲介紹

- 5x5棋盤，玩家從棋盤兩側開始
- 每個角色有獨特的卡牌池
- 每回合看到角色的整個卡池（戰士 8 張、法師 8 張、盜賊 9 張），選 1～3 張出牌，魔力總和不能超過目前魔力
- 卡牌分為移動和攻擊兩種類型
- 攻擊卡有3x3的攻擊範圍，可造成不同傷害

## 網址

| 項目 | 網址 |
|---|---|
| 遊戲 | https://autochess.yanchen.app/ |
| 大廳（登入） | https://game.yanchen.app/ |

## 影片

| 影片 | 長度 | 內容 | 網址 |
|---|---|---|---|
| 驗收片 | 1:58 | 正式環境兩位玩家從大廳登入，同局打完 5 回合到結算；左桌機（戰士）、右手機（法師），疊步驟字幕 | https://autochess.yanchen.app/media/auto-chess-acceptance.mp4 |
| 宣傳片 | 0:53 | 同一局的真實畫面剪輯，含標題卡與字幕 | https://autochess.yanchen.app/media/auto-chess-promo.mp4 |

播放頁與審片表：https://html.yanchen.app/auto-chess-videos/

重錄與合成（需 ffmpeg；帳號 JSON 格式見 `tests/production/video.mjs` 開頭）：

1. 錄正式環境畫面：
   ```
   node tests/production/video.mjs --accounts <帳號 JSON> --out <錄影目錄>
   ```
2. 合成驗收片與宣傳片：
   ```
   node tests/production/video-compose.mjs --take <錄影目錄> --out <輸出目錄>
   ```

## 技術架構

| 部分 | 位置 | 說明 |
|---|---|---|
| 前端 | `src/` | React（Create React App）+ styled-components；建置到 `build/` |
| 對局伺服器 | `server/src/worker.js`、`api.js` | Worker 入口與 `/api/*` 路由 |
| 對局狀態 | `server/src/room.js` | Durable Object `GameRoom`，每局一個，WebSocket 推送狀態 |
| 目錄與票證 | `server/src/directory.js` | Durable Object `Directory`（SQLite）：`used_tickets`、`games` |
| 驗票 | `server/src/lobbyTicket.js` | ES256 + 大廳 JWKS，檢查 `iss`、`aud=auto-chess`、`exp`、`jti` 只能用一次 |
| 回合結算 | `src/services/roundEngine.js` | 前端與 `server/src/game.js` 共用 |
| 部署設定 | `server/wrangler.toml` | 自訂網域、靜態資源 `../build`、Durable Object 綁定 |

## 安裝與測試

1. 安裝依賴：
   ```
   npm ci
   ```
2. 前端單元測試：
   ```
   CI=true npx react-scripts test --watchAll=false
   ```
3. 伺服器單元測試（Node 22 內建 test runner）：
   ```
   npm run test:server
   ```
4. 大廳整合實測（Playwright；起測試大廳 `localhost:8897` 與遊戲 Worker `localhost:5299`，兩個帳號打完一場）：
   ```
   LOBBY_WORKER_DIR=<game-lobby 目錄> npm run test:lobby
   ```
   沒設 `LOBBY_WORKER_DIR` 時改用 `tests/lobby/fakeLobby.mjs`，登入頁與 SDK 讀 `LOBBY_PUBLIC` 指定的 game-lobby `public/`。截圖與結果寫到 `docs/screenshots/lobby-sso/`。

## 部署

```
npm run deploy
```

先建置前端，再在 `server/` 執行 `wrangler deploy`（需要已登入 wrangler 的 Cloudflare 帳號）。

- `.github/workflows/ci.yml`：pull request 與推送 `main` 時跑單元測試、伺服器測試、建置。
- `.github/workflows/deploy.yml`：推送 `main` 時部署；repo 沒設 `CLOUDFLARE_API_TOKEN` secret 時跳過部署並留警告。

## 遊戲功能

### 已完成功能
- 角色選擇（戰士、法師、盜賊）
- 遊戲對戰配對系統
- 卡牌選擇與使用界面
- 棋盤顯示與操作
- 玩家狀態顯示
- 攻擊模式視覺化

### 開發中功能
- 回合執行動畫效果
- 遊戲歷史記錄
- 角色技能系統
- 遊戲排行榜

## 遊戲規則

本作是原創設計，沒有對應的實體桌遊；規則以 `openspec/specs/game-rules/spec.md` 為準，本段是摘要。

1. **開始遊戲**：玩家選擇角色後可以創建或加入一個遊戲。
2. **準備階段**：每位玩家看到自己角色的整個卡池（戰士 8 張、法師 8 張、盜賊 9 張），選 1～3 張用於本回合，魔力總和不能超過目前魔力。
3. **行動階段**：先結算雙方的移動卡（依座位順序，不能走進有人的格子），再結算雙方的攻擊卡。
4. **結算階段**：計算攻擊傷害，更新玩家生命值和魔力值；每回合結束回復角色初始魔力的一半（無條件捨去），不超過初始魔力。
5. **勝負條件**：當一方玩家生命值歸零時，遊戲結束，另一方獲勝。

| 方向 | 建立者（左側，起點 (0,2)） | 加入者（右側，起點 (4,2)） |
|---|---|---|
| 前進 | 往右（+x） | 往左（−x） |
| 左／右 | 往上（−y）／往下（+y） | 往下（+y）／往上（−y） |
| 攻擊範圍 | 3×3 中心為自己，第一列是面向的前方一格 | 同左，依加入者面向 |

朝向與魔力回復取自 `src/utils/gameLogic.js` 與 `7675500` 版的 `src/firebase/gameService.js`，攻擊範圍擺法依卡牌說明推定；詳見 `openspec/specs/game-rules/spec.md`。

## 聯繫與支持

如有問題或建議，請提交Issue或Pull Request。
