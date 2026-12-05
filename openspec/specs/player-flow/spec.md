# player-flow

## Purpose

玩家從首頁到對局頁看到的操作。程式基準為 `96f279a` 加上本分支修正。本檔描述目前行為；名稱以「缺口」開頭的需求是已知錯誤，不是目標，修正時應改寫。

## Requirements

### Requirement: 建立遊戲
玩家輸入名稱並選擇角色後，系統 SHALL 建立遊戲並進入對局頁。

#### Scenario: 建立並進入（FLOW-01）
- **WHEN** 玩家輸入名稱、選擇角色並建立遊戲
- **THEN** 畫面進入該遊戲的對局頁

### Requirement: 選牌
玩家 SHALL 最多選 3 張卡，並可取消已選的卡。

#### Scenario: 張數上限與取消（FLOW-02）
- **WHEN** 玩家選第 4 張，或再點一次已選的卡
- **THEN** 第 4 張不會選入；已選的卡會取消

#### Scenario: 下一回合清空選牌（FLOW-04）
- **WHEN** 對局進入下一回合
- **THEN** 已選卡牌歸零（0/3）

### Requirement: 回合狀態提示
對局頁 SHALL 依雙方準備狀態顯示提示。

#### Scenario: 雙方都已確認（FLOW-05）
- **WHEN** 雙方都確認選牌
- **THEN** 顯示「雙方已確認，可以執行回合」與執行回合按鈕

### Requirement: 離開對局頁
離開對局頁時，系統 SHALL 取消對局訂閱。

#### Scenario: 取消訂閱（FLOW-03）
- **WHEN** 玩家離開對局頁
- **THEN** 對局訂閱已取消

### Requirement: 手機版面
對局頁在 375px 寬 SHALL 沒有橫向捲動，標題單行、卡牌每列兩張。

#### Scenario: 375px 寬開啟對局頁（瀏覽器檢查）
- **WHEN** 以 375×812 開啟對局頁
- **THEN** `scrollWidth` 等於視窗寬度

### Requirement: 缺口：進入與離開流程
目前首頁、重玩與離開流程 SHALL 無法正確銜接。

#### Scenario: 遊戲 ID 遺失（FLOW-G1）
- **WHEN** 玩家在首頁輸入遊戲 ID 後前往選角
- **THEN** 選角頁沒有帶入該 ID

#### Scenario: 登入失敗沒有提示（FLOW-G2）
- **WHEN** 匿名登入失敗
- **THEN** 首頁沒有顯示錯誤

#### Scenario: 再玩一次（FLOW-G5）
- **WHEN** 玩家在結束畫面選擇再玩一次
- **THEN** 進入空白頁

### Requirement: 缺口：魔力與選牌
目前選牌 SHALL 只檢查單張卡的魔力，且不能跳過回合。

#### Scenario: 總魔力超過上限（FLOW-G3）
- **WHEN** 每張卡都付得起，但總和超過現有魔力
- **THEN** 仍可一起選取

#### Scenario: 無卡可出（FLOW-G4）
- **WHEN** 魔力低於 10
- **THEN** 沒有卡可選，也不能跳過回合

### Requirement: 缺口：管理頁統計
目前管理頁的角色勝率 SHALL 是固定數字。

#### Scenario: 查看角色勝率（FLOW-G7）
- **WHEN** 開啟管理頁
- **THEN** 角色勝率與對局資料無關

## Evidence and limits

| 條件 | 證據 | 狀態 |
|---|---|---|
| FLOW-01～05 | `src/__tests__/playerFlow.test.js` | 通過 |
| FLOW-G1～G5、G7 | 同上 | 缺口已重現 |
| 兩人對局到終局、重新整理還原、手機版面 | Chromium 連本機模擬器，桌面與 375×812 各一頁 | 通過 |

- 截圖可見：選角頁標題是深色字配深色背景，不易閱讀。
- 雙方都看得到「執行回合」，同時按下只結算一次（ONLINE-08）。
- 讀碼得出、未實測：管理頁的熱門卡牌是固定資料。
