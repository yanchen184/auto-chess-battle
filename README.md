# 自走棋對戰遊戲

一款基於React和Firebase的自走棋對戰遊戲，版本 v0.2.3

## 遊戲介紹

這是一款雙人對戰的自走棋遊戲，遊戲特點：

- 5x5棋盤，玩家從棋盤兩側開始
- 每個角色有獨特的卡牌池
- 每回合從卡池抽取10張卡，選擇3張進行戰鬥
- 卡牌分為移動和攻擊兩種類型
- 攻擊卡有3x3的攻擊範圍，可造成不同傷害

## 線上演示

遊戲線上演示版本：[https://yanchen184.github.io/auto-chess-battle](https://yanchen184.github.io/auto-chess-battle)

## 技術架構

- 前端：React + styled-components
- 後端/數據庫：Firebase (Firestore + Realtime Database)
- 狀態管理：React Context API
- 路由：React Router

## 如何開始

1. 複製儲存庫：
   ```
   git clone https://github.com/yanchen184/auto-chess-battle.git
   cd auto-chess-battle
   ```

2. 安裝依賴：
   ```
   npm ci
   ```

3. 啟動開發服務器（連正式 Firebase；`functions/` 未部署到正式專案前，建立、加入、出牌與結算都會失敗）：
   ```
   npm start
   ```

4. 在瀏覽器打開 [http://localhost:3000](http://localhost:3000)

## 本機模擬器開發

建立、加入、出牌與結算都由 `functions/index.js` 的 Cloud Functions callable 寫入；客戶端只讀。需要 Java 21 與 Firebase CLI。在 Git Bash 執行：

1. 安裝 functions 依賴，並把共用的結算程式複製到 `functions/shared/`：
   ```
   npm --prefix functions ci
   npm --prefix functions run sync
   ```

2. 啟動模擬器（專案 `demo-auto-chess`，連接埠見 `firebase.emulators.json`）：
   ```
   firebase emulators:start --config firebase.emulators.json --project demo-auto-chess --only auth,firestore,database,functions
   ```

3. 另開終端機，讓 app 連模擬器：
   ```
   REACT_APP_FIREBASE_EMULATOR=true npm start
   ```

4. 執行全部測試（先同步共用程式，再自動啟動與關閉模擬器）：
   ```
   CI=true npm run test:emulator
   ```

改了 `src/services/roundEngine.js`、`src/models/cards.js` 或 `src/models/characters.js` 後，要重跑第 1 步的 `sync`，functions 才會用到新版。

## Firebase 配置

本項目使用 Firebase 進行後端服務，已經配置好了相關檔案：

- `src/firebase/config.js`: Firebase Web App 配置
- `firebase.json`: Firebase 專案配置
- `firestore.rules`: Firestore 安全規則（對局與紀錄客戶端只讀）
- `database.rules.json`: Realtime Database 安全規則（對局成員可讀、私人出牌本人可讀，客戶端不可寫；尚未部署到正式專案）
- `firestore.indexes.json`: Firestore 索引配置
- `functions/`: Cloud Functions（`createGame`、`joinGame`、`submitCards`、`executeRound`；尚未部署到正式專案）

部署 Cloud Functions 需要 Blaze 方案。規則與 functions 須一起部署：只部署規則，前端將無法建立、加入或出牌。

部署順序（正式專案 `j70717-3800e`，本 PR 未執行任何部署）：

1. 專案升級為 Blaze 方案。
2. 以 Firebase CLI 對 `j70717-3800e` 部署 `database`、`firestore`、`functions` 三個目標（`firebase.json` 的 functions predeploy 會先執行 `sync`）。
3. 在 Firebase Console 確認四支 callable 已上線、規則已更新。
4. 最後才合併到 `main`，由 GitHub Actions 發佈前端。順序相反時，新前端會呼叫還不存在的 callable。

未設定的項目：App Check（callable 目前只檢查登入）；`functions/index.js` 以 `setGlobalOptions({ maxInstances: 10 })` 限制每支函式最多 10 個實例。

## 部署到 GitHub Pages

- `.github/workflows/ci.yml`：pull request 與推送 `main` 時執行 functions 語法檢查、單元與模擬器測試、建置，不部署。
- `.github/workflows/deploy.yml`：推送 `main` 時測試、建置並發佈到 `gh-pages` 分支。
- 2026-12-06 查 `https://yanchen184.github.io/auto-chess-battle/` 回 404，GitHub Pages API 也回 404：repo 尚未啟用 Pages。需在 repo Settings → Pages 選 `gh-pages` 分支後網址才會生效。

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

1. **開始遊戲**：玩家選擇角色後可以創建或加入一個遊戲。
2. **準備階段**：每位玩家從自己的卡牌池中抽取10張卡牌，然後選擇3張用於本回合。
3. **行動階段**：雙方玩家的行動同時執行，按照以下順序：先執行移動卡，再執行攻擊卡。
4. **結算階段**：計算攻擊傷害，更新玩家生命值和魔力值；每回合結束回復角色初始魔力的一半（無條件捨去），不超過初始魔力。
5. **勝負條件**：當一方玩家生命值歸零時，遊戲結束，另一方獲勝。

| 方向 | 建立者（左側，起點 (0,2)） | 加入者（右側，起點 (4,2)） |
|---|---|---|
| 前進 | 往右（+x） | 往左（−x） |
| 左／右 | 往上（−y）／往下（+y） | 往下（+y）／往上（−y） |
| 攻擊範圍 | 3×3 中心為自己，第一列是面向的前方一格 | 同左，依加入者面向 |

朝向與魔力回復取自舊程式 `src/utils/gameLogic.js`、`src/firebase/gameService.js`，攻擊範圍擺法依卡牌說明推定；詳見 `openspec/specs/game-rules/spec.md`。

## 聯繫與支持

如有問題或建議，請提交Issue或Pull Request。
