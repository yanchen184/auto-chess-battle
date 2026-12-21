# player-flow

## Purpose

玩家從首頁到對局頁看到的操作。依 `src/pages/`、`src/contexts/GameContext.js`、`src/services/gameService.js`。本檔描述目前行為。

## Requirements

### Requirement: 建立遊戲
已登入大廳的玩家選擇角色後，系統 SHALL 建立遊戲並進入對局頁；玩家名稱是大廳暱稱。

#### Scenario: 建立並進入（FLOW-01）
- **WHEN** 玩家選擇角色並建立遊戲
- **THEN** 畫面進入該遊戲的對局頁

### Requirement: 進入與重玩流程
首頁輸入的遊戲 ID SHALL 帶到選角頁；伺服器拒絕加入時顯示原因；結束後「再玩一次」SHALL 回到選角頁。

#### Scenario: 帶入遊戲 ID（FLOW-07）
- **WHEN** 玩家在首頁輸入遊戲 ID 後按加入遊戲
- **THEN** 選角頁的遊戲 ID 欄位已填入該 ID，加入後進入對局頁

#### Scenario: 拒絕加入（FLOW-08）
- **WHEN** 伺服器拒絕加入
- **THEN** 顯示伺服器回的原因

#### Scenario: 再玩一次（FLOW-10）
- **WHEN** 玩家在結束畫面選擇再玩一次
- **THEN** 進入選角頁 `/select`

### Requirement: 選牌
玩家 SHALL 最多選 3 張卡，並可取消已選的卡；選牌以已選卡牌魔力總和加上新卡檢查是否超過現有魔力。

#### Scenario: 張數上限與取消（FLOW-02）
- **WHEN** 玩家選第 4 張，或再點一次已選的卡
- **THEN** 第 4 張不會選入；已選的卡會取消

#### Scenario: 總魔力超過上限（FLOW-09）
- **WHEN** 魔力 30，已選橫掃（30），再選猛擊（20）
- **THEN** 猛擊不會選入

#### Scenario: 下一回合清空選牌（FLOW-04）
- **WHEN** 對局進入下一回合
- **THEN** 已選卡牌歸零（0/3）

### Requirement: 每回合都有卡可出
每回合開始時，玩家魔力 SHALL 至少付得起自己卡池最便宜的卡。

依據：開局魔力為初始值（80／120／100）；每回合結束回復初始魔力的一半（ROUND-10），回合開始的最低魔力是 40／60／50，三個卡池最便宜的卡都是 10。伺服器要求每回合出 1～3 張，沒有「跳過回合」。

#### Scenario: 最低魔力仍可出牌（FLOW-12）
- **WHEN** 戰士魔力為回合開始的最低值 40
- **THEN** 可以選「前進1格」並確認

### Requirement: 對局連線
對局頁 SHALL 經 WebSocket 對局連線送出確認選牌與執行回合；伺服器拒絕時顯示原因且不離開對局；驗票失敗顯示原因；離開對局頁時關閉連線。

#### Scenario: 送出指令（FLOW-03）
- **WHEN** 玩家確認選牌、執行回合
- **THEN** 指令經對局連線送出

#### Scenario: 雙方都已確認（FLOW-05）
- **WHEN** 雙方都確認選牌
- **THEN** 顯示「雙方已確認，可以執行回合」與執行回合按鈕；重新整理後還原本人出牌

#### Scenario: 拒絕出牌（FLOW-06）
- **WHEN** 伺服器拒絕出牌
- **THEN** 顯示原因，留在對局頁

#### Scenario: 驗票失敗（FLOW-14）
- **WHEN** 對局連線回 `auth-failed`
- **THEN** 顯示原因

#### Scenario: 離開對局頁（FLOW-15）
- **WHEN** 玩家離開對局頁
- **THEN** 對局連線關閉

### Requirement: 平手畫面
雙方同時歸零時，對局頁 SHALL 顯示「平手！」與「雙方同時倒下，平手！」，並提供再玩一次與返回首頁。

#### Scenario: 顯示平手（FLOW-13）
- **WHEN** 雙方生命都是 0
- **THEN** 顯示平手，按再玩一次進入選角頁

### Requirement: 紀錄頁
紀錄頁（`#/admin`）SHALL 顯示 `GET /api/me/games` 的我的對局，以及 `GET /api/stats` 由已結束對局計算的角色勝率；沒有勝者或勝者不是對局玩家的對局不計入。

#### Scenario: 查看紀錄（FLOW-11）
- **WHEN** 伺服器回傳我的對局與角色勝率
- **THEN** 紀錄頁顯示兩者

### Requirement: 手機版面
對局頁在 390px 寬 SHALL 可以完成整局。首頁、對局頁與結束畫面在 390px 手機視窗 SHALL 沒有水平溢出；首頁表單與輸入框以 `box-sizing: border-box` 計寬（`src/pages/Home.js:29`、`src/pages/Home.js:56`）。

#### Scenario: 手機打完一局（roundtrip.ui.mjs）
- **WHEN** 以 390×844 加入對局並出牌到終局
- **THEN** 顯示勝負畫面

#### Scenario: 手機無水平溢出（live-play.mjs）
- **WHEN** 以 390×844 手機情境（chromium、webkit 加 isMobile）從大廳卡片進入、加入對局並打到終局
- **THEN** 首頁、第 3 回合與結束畫面的 `innerWidth` 與 `scrollWidth` 都不超過 390

#### Scenario: 已確認列不蓋卡牌（live-play.mjs）
- **WHEN** 390×844 手機視窗按下「確認選擇」後
- **THEN** 確認列改回一般排版、排在卡牌之後（`src/components/game/CardSelection.js` 的 `ConfirmBar`，已確認時 `position: static`），捲到頂時沒有任何卡牌與確認列重疊

### Requirement: 對局頁視覺對齊
對局頁與結束畫面 SHALL 依 `docs/pixel-match/targets/` 排版：寬度大於 900px 時兩欄，右欄 565px 放選牌與戰鬥紀錄（`src/pages/Game.js:201`），棋盤格 99px（`src/components/game/GameBoard.js:10`）；900px 以下單欄。結束畫面顯示勝負、勝者頭像、狀態訊息與「第 N 回合結束」，桌機另加剩餘生命（`src/pages/Game.js:626`），兩個按鈕直排。

#### Scenario: 正式站量測（pixelmatch.mjs）
- **WHEN** 以 1440×900 與 390×844 從大廳登入打到第 3 回合與終局
- **THEN** 各區塊與目標稿的差距在容差內或已在 `docs/pixel-match/diff-table.md` 說明，且頁面沒有水平捲動

## Evidence and limits

| 條件 | 證據 | 狀態 |
|---|---|---|
| FLOW-01～15 | `src/__tests__/playerFlow.test.js` | 通過 |
| 勝敗計算（STATS-01～03） | `src/__tests__/characterStats.test.js` | 通過 |
| 桌機 1440 與手機 390 從大廳登入打完一場 | `tests/lobby/roundtrip.ui.mjs`，`docs/screenshots/lobby-sso/` | 通過 |
| 對局頁視覺對齊 | `tests/production/pixelmatch.mjs`，`docs/pixel-match/diff-table.md` | 通過 |
| 手機無水平溢出 | `tests/production/live-play.mjs` | 見 `docs/screenshots/production/live-2026-12-21/report.json` |
| 已確認列不蓋卡牌 | `tests/production/live-play.mjs` 的 `confirmBarCoversCards` | 見 `docs/screenshots/production/live-2026-12-21-balance/report.json` |

- 讀碼得出、未實測：紀錄頁的熱門卡牌仍是固定資料。
