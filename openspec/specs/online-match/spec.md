# online-match

## Purpose

雙人對局的建立、加入、同步與資料權限，由 Cloudflare Worker `auto-chess`（`server/`）執行。依 `server/src/worker.js`、`server/src/api.js`、`server/src/room.js`、`server/src/game.js`、`server/src/directory.js`、`src/services/gameService.js`。本檔描述目前行為。

## Requirements

### Requirement: 對局儲存
每局 SHALL 存在以遊戲 ID 命名的 Durable Object `GameRoom`：storage 鍵 `game` 存對局、`secrets` 存本回合各玩家的出牌。Durable Object `Directory`（名稱 `global`）SHALL 以 SQLite 表 `games` 記每局的建立者、對手、角色、狀態與勝者，供「我的對局」與角色勝率查詢；表 `used_tickets` 記用過的票證 jti。

#### Scenario: 建立與加入寫入索引（Directory、GameRoom 單元測試）
- **WHEN** 玩家建立對局，另一位玩家加入
- **THEN** `games` 有該局一列，建立者與加入者都查得到；同一位對手重新加入不再寫入

### Requirement: 建立與加入
`POST /api/games` SHALL 以票證身分建立對局，建立者坐座位 1、在 (0,2)，回 201 與 `gameId`。`POST /api/games/:id/join` SHALL 讓第二位玩家坐座位 2、在 (4,2)，狀態變 ready；不存在的遊戲回 404，加入自己的遊戲或第三人加入回 409，同一位對手再加入回原局且對局不變。角色不是 warrior、mage、rogue，或遊戲 ID 不符 `^[A-Za-z0-9_-]{1,64}$`，回 400。

#### Scenario: 建立與加入（game.test.js、api.test.js）
- **WHEN** 玩家 A 建立、玩家 B 加入
- **THEN** 座位、起始位置與角色數值正確，狀態 ready

#### Scenario: 不可加入（game.test.js、roundtrip.ui.mjs）
- **WHEN** 加入不存在的遊戲、自己的遊戲，或第三人加入已開始的遊戲
- **THEN** 分別回 404、409、409

### Requirement: 對局連線
`GET /api/games/:id/socket` SHALL 升級為 WebSocket；第一則訊息必須是 `{type:'auth', ticket}`。驗票通過且是這局成員時，伺服器 SHALL 回 `welcome` 與 `state`（對局與本人的 `ownSelection`）；壞票回 `auth-failed`（status 401），非成員回 `auth-failed`（status 404），兩者都以 4401 關閉連線。未驗票就送其他指令，連線以 4401 關閉。之後對局每次變動都推 `state` 給每個已驗票的成員。

#### Scenario: 驗票（room.test.js、roundtrip.ui.mjs）
- **WHEN** 成員、非成員、壞票各自連線
- **THEN** 成員收到 welcome 與對局；非成員與壞票收到 auth-failed 並被關閉

#### Scenario: 斷線重連（gameService.test.js）
- **WHEN** 連線中斷
- **THEN** 前端向大廳拿新票證重連；驗票失敗不再重連

### Requirement: 選牌與回合結算
WebSocket 指令 `{type:'submit', cardIds}` SHALL 檢查 1～3 張、不重複、都在本人角色卡池內、魔力足夠、本回合未選過，通過後存進 `secrets`，對局只把本人 `isReady` 設為 true。出牌只推給本人（`ownSelection`），對手只看到 `isReady`。`{type:'execute'}` SHALL 在雙方都確認後以伺服器保存的出牌結算一次，清空 `secrets`；結束時把勝者寫入 `games`。同一局的指令依序處理。

#### Scenario: 出牌保密（room.test.js、roundtrip.ui.mjs）
- **WHEN** 一方確認選牌
- **THEN** 本人的 `ownSelection` 是自己的出牌；對手收到的 `state` 沒有出牌，只有 `isReady`

#### Scenario: 同時執行（room.test.js）
- **WHEN** 同一回合送出兩次執行
- **THEN** 只結算一次

#### Scenario: 不能結算（game.test.js）
- **WHEN** 人數不足或只有一方確認時執行
- **THEN** 回錯誤，回合不結算

#### Scenario: 伺服器檢查出牌（game.test.js）
- **WHEN** 非成員、等待中、魔力不足、別的角色的牌、超過三張
- **THEN** 拒絕且不寫入

#### Scenario: 打到終局（game.test.js、room.test.js、roundtrip.ui.mjs）
- **WHEN** 雙方出牌一路打到一方生命歸零
- **THEN** 對局 finished、寫入勝者並推給雙方；之後不能再選牌或執行

### Requirement: 請求限制
HTTP 請求內容超過 1KB SHALL 回 413，不是 JSON 物件回 400；WebSocket 訊息超過 2048 字元或不是 JSON 物件回 `error`。跨來源請求只接受 `ALLOWED_ORIGINS`（正式為 `https://autochess.yanchen.app`），其他來源回 403；未知路徑回 404。

#### Scenario: 限制（api.test.js、room.test.js）
- **WHEN** 送出過大或格式錯誤的請求、從其他網站呼叫 API
- **THEN** 分別回 413／400、403

## Evidence and limits

| 條件 | 證據 | 狀態 |
|---|---|---|
| 對局規則、加入、出牌、結算 | `server/test/game.test.js`（`npm run test:server`） | 通過 |
| WebSocket 驗票、出牌保密、同時執行 | `server/test/room.test.js` | 通過 |
| HTTP API、CORS、請求限制 | `server/test/api.test.js` | 通過 |
| 索引與用過的票證 | `server/test/directory.test.js` | 通過 |
| 前端連線、重連 | `src/__tests__/gameService.test.js` | 通過 |
| 兩人瀏覽器從大廳登入打完一場、局外人被拒、DB 查詢 | `tests/lobby/roundtrip.ui.mjs`（本機 wrangler dev），`docs/screenshots/lobby-sso/` | 通過 |

- 單元測試以 Node 的 `node:sqlite` 與記憶體 storage 代替 Durable Object；Durable Object 本身的行為由 `npm run test:lobby` 的 wrangler dev 驗證。
