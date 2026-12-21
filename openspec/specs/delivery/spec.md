# delivery

## Purpose

能否安裝、建置與部署。依 `package.json`、`server/wrangler.toml`、`.github/workflows/ci.yml`、`.github/workflows/deploy.yml`。本檔描述目前行為。

## Requirements

### Requirement: 部署目標
遊戲 SHALL 部署為 Cloudflare Worker `auto-chess`，綁定自訂網域 `autochess.yanchen.app`：`build/` 由 assets 提供，`/api/*` 由 Worker 處理。`npm run deploy`（`scripts/deploy.mjs`）SHALL 以目前 git commit 建置前端，再在 `server/` 執行 `npx wrangler@4.171.1 deploy`。

#### Scenario: 設定檔檢查
- **WHEN** 讀 `server/wrangler.toml`
- **THEN** route 為 `autochess.yanchen.app`（custom_domain），assets 目錄為 `../build`，`run_worker_first` 為 `/api/*`，`LOBBY_ORIGIN` 為 `https://game.yanchen.app`

### Requirement: 版本識別
`public/index.html` SHALL 輸出 `<meta name="build-commit">`，值取自建置時的 `REACT_APP_COMMIT`：`scripts/deploy.mjs` 帶入 `git rev-parse HEAD`（工作區有未提交改動時加 `-dirty`），`deploy.yml` 帶入 `github.sha`，其餘建置用 `.env` 的 `local`。

#### Scenario: 比對正式站版本（live-play.mjs）
- **WHEN** 從大廳卡片開啟 `autochess.yanchen.app`
- **THEN** `report.json` 的 `buildCommit` 等於部署時的 main commit

### Requirement: 網站圖示
`public/` SHALL 提供 `favicon.ico`（16/32/48）、`icon.svg`、`logo192.png`、`logo512.png`，點陣檔由 `scripts/build-icons.mjs` 從 `public/icon.svg` 產生；`manifest.json` 與 `index.html` 引用的圖示都存在。

#### Scenario: 圖示請求（live-play.mjs）
- **WHEN** 以 chromium、firefox、webkit 開啟遊戲頁
- **THEN** 沒有 HTTP 400 以上的請求

### Requirement: CI 與自動部署
`ci.yml` SHALL 在 pull request 與推送 main 時執行 `npm ci`、前端單元測試、`npm run test:server` 與建置。`deploy.yml` SHALL 在推送 main 時重跑測試與建置；repo 設有 `CLOUDFLARE_API_TOKEN` 時以 wrangler 部署，沒有時只發出警告、不部署。

#### Scenario: 推送功能分支（設定檔檢查）
- **WHEN** 只推送 main 以外的分支
- **THEN** 不觸發部署

### Requirement: 全新安裝與建置
repo SHALL 提交與 `package.json` 同步的完整鎖檔，讓乾淨副本可以安裝並建置。

#### Scenario: npm ci 後建置（指令檢查）
- **WHEN** 在乾淨副本執行 `npm ci`，再執行 `CI=true npm run build`
- **THEN** 兩者都成功

### Requirement: 本機開發
`npm run test:lobby` SHALL 以 wrangler dev 起本機大廳（`localhost:8897`）與遊戲 Worker（`localhost:5299`），狀態存在 `node_modules/.cache/lobby-ui/`，不連正式服務。

#### Scenario: 本機端到端（roundtrip.ui.mjs）
- **WHEN** 設定 `LOBBY_WORKER_DIR` 指向大廳 repo 後執行 `npm run test:lobby`
- **THEN** 兩個帳號從大廳登入打完一場並登出

## Evidence and limits

| 條件 | 證據 | 狀態 |
|---|---|---|
| CI 步驟 | `.github/workflows/ci.yml` | 由 PR 的 CI 執行 |
| 部署 | `npm run deploy` 對 `autochess.yanchen.app` | 見 `docs/lobby-sso.md` |
| 本機端到端 | `npm run test:lobby` | 通過 |
| 正式環境端到端 | `tests/production/acceptance.mjs`、`tests/production/card-entry.mjs` | 2026-12-08 通過，結果見 `docs/lobby-sso.md` |
| 三引擎正式站對局、圖示、版本識別 | `tests/production/live-play.mjs`，`docs/screenshots/production/live-2026-12-21/` | 2026-12-21 對 6459ff5 三引擎通過，見該目錄 `report.json` |
| 驗收影片 | `tests/production/video.mjs` 錄影、`tests/production/video-compose.mjs` 合成，輸出 `public/media/auto-chess-acceptance.mp4`、`public/media/auto-chess-promo.mp4` | 2026-12-21 對 6459ff5 重錄 |

- 2026-12-08 與 2026-12-21 `gh secret list` 沒有 `CLOUDFLARE_API_TOKEN`，推送 main 時 `deploy.yml` 只建置；正式部署在本機執行 `npm run deploy`。
