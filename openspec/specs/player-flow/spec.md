# player-flow

## Purpose

玩家從首頁到對局頁看到的操作。程式基準為 `96f279a`。本檔描述目前行為；名稱以「缺口」開頭的需求是已知錯誤，不是目標，修正時應改寫。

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

#### Scenario: 離開後仍在訂閱（FLOW-G6）
- **WHEN** 玩家離開對局頁
- **THEN** 對局訂閱沒有取消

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
| FLOW-01～02 | `src/__tests__/playerFlow.test.js` | 通過 |
| FLOW-G1～G7 | 同上 | 缺口已重現 |
| 建立遊戲、等待對手 | Chromium 連本機模擬器；375px 寬沒有橫向捲動 | 通過 |

- 截圖可見：選角頁標題是深色字配深色背景，不易閱讀。
- 讀碼得出、未實測：下一回合的已選卡沒有清空；雙方都看得到「執行回合」；管理頁的熱門卡牌也是固定資料。
