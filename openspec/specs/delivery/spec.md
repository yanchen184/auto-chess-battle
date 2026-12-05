# delivery

## Purpose

能否安裝、建置與部署。程式基準為 `96f279a` 加上本分支修正。本檔描述目前行為；名稱以「缺口」開頭的需求是已知錯誤，不是目標，修正時應改寫。

## Requirements

### Requirement: 部署條件
`deploy.yml` SHALL 在 push 到 main 時安裝、建置並發佈到 `gh-pages`。

#### Scenario: 推送功能分支（設定檔檢查）
- **WHEN** 只推送 main 以外的分支
- **THEN** 不觸發部署

### Requirement: 全新安裝與建置
repo SHALL 提交與 `package.json` 同步的完整鎖檔，並固定 TypeScript 4.9.5，讓乾淨副本可以安裝並建置。

#### Scenario: npm ci 後建置（指令檢查）
- **WHEN** 在只含 git 追蹤檔案的乾淨副本執行 `npm ci`，再執行 `CI=true PUBLIC_URL=. npm run build`
- **THEN** 兩者都成功

### Requirement: 本機模擬器開發
設定 `REACT_APP_FIREBASE_EMULATOR=true` 時，app SHALL 連 `firebase.emulators.json` 的本機模擬器（專案 `demo-auto-chess`），不連正式 Firebase。

#### Scenario: 連模擬器啟動（瀏覽器檢查）
- **WHEN** 啟動模擬器後以 `REACT_APP_FIREBASE_EMULATOR=true npm start` 開啟 app 並建立對局
- **THEN** 對局寫入模擬器

### Requirement: 缺口：線上網址無法使用
目前 README 的線上網址 SHALL 回傳 404。

#### Scenario: 開啟線上網址（HTTP 檢查）
- **WHEN** 2026-12-05 開啟 `https://yanchen184.github.io/auto-chess-battle/`
- **THEN** 回傳 404

## Evidence and limits

| 條件 | 證據 | 狀態 |
|---|---|---|
| 部署條件 | `.github/workflows/deploy.yml` | 只讀設定，未觸發 |
| 安裝與建置 | 乾淨副本 `npm ci` 與 `npm run build`，Node 24 | 通過 |
| 本機模擬器開發 | dev server 連模擬器，兩個 Chromium 頁面對局 | 通過 |
| 線上網址 | HTTP 狀態碼 | 缺口已重現 |

- 部署流程使用 Node 16，未用該版本測試。
