# 更新日誌

所有對此項目的顯著更改都將記錄在此文件中。

## [未發佈] - 2026-12-08

### 變更
- 對局伺服器與登入改用 Cloudflare Worker（`server/`），部署到 `autochess.yanchen.app`；對局狀態存在 Durable Object `GameRoom`，對局目錄與用過的票證存在 `Directory`
- 身分改為直接驗遊戲王大廳票證（ES256 + JWKS、`aud=auto-chess`、`jti` 只能用一次），遊戲內只保留大廳登入
- 移除 Firebase（Auth、Firestore、Realtime Database、Cloud Functions）與 GitHub Pages 部署

## [0.2.3] - 2025-04-08

### 修復
- 修復 CharacterSelect.js 中的 "Cannot read properties of null (reading 'id')" 錯誤
- 增強用戶驗證檢查，確保 currentPlayer 存在時才允許創建或加入遊戲
- 改進 GameContext.js 中的用戶數據初始化流程，增加無效數據處理

## [0.2.2] - 2025-04-08

### 修復
- 修復 Game.js 中 `setGameDoc is not defined` 連結錯誤

## [0.2.1] - 2025-04-08

### 修復
- 修復 ESLint 警告，解決未使用變量和依賴項問題
- 修改 Admin.js 中未使用的 characters 和 setCharacters 變量
- 修改 Game.js 中未使用的變量和函數：isValidMove, calculateAttackEffect, currentGame 等
- 修改 Home.js 中未使用的 uuidv4 引用
- 修改 gameService.js 中未使用的 gamesQuery 和 movesQuery 變量
- 修復 Game.js 中 useEffect 的依賴項問題

## [0.2.0] - 初始版本

### 特性
- 基本的自走棋對戰系統
- 角色選擇功能
- 卡牌選擇和使用界面
- 5x5 棋盤遊戲區域
- 實時對戰功能
- Firebase 後端整合
