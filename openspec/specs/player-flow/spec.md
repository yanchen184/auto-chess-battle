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

### Requirement: 登入身分
玩家 ID SHALL 取自 Firebase Auth 的 uid；localStorage 只保留名稱與角色。匿名登入失敗時首頁 SHALL 顯示錯誤。

#### Scenario: 以登入身分為準（FLOW-06）
- **WHEN** localStorage 留有舊的玩家 ID
- **THEN** 玩家 ID 改為目前登入的 uid，名稱保留

#### Scenario: 登入失敗提示（FLOW-08，原 FLOW-G2）
- **WHEN** 匿名登入失敗
- **THEN** 首頁顯示「身份驗證失敗。請刷新頁面重試。」

### Requirement: 進入與重玩流程
首頁輸入的遊戲 ID SHALL 帶到選角頁；結束後「再玩一次」SHALL 回到選角頁。

#### Scenario: 帶入遊戲 ID（FLOW-07，原 FLOW-G1）
- **WHEN** 玩家在首頁輸入遊戲 ID 後按加入遊戲
- **THEN** 選角頁的遊戲 ID 欄位已填入該 ID

#### Scenario: 再玩一次（FLOW-10，原 FLOW-G5）
- **WHEN** 玩家在結束畫面選擇再玩一次
- **THEN** 進入選角頁 `/select`

### Requirement: 選牌魔力總和
選牌 SHALL 以已選卡牌魔力總和加上新卡檢查是否超過現有魔力；已選的卡可取消。

#### Scenario: 總魔力超過上限（FLOW-09，原 FLOW-G3）
- **WHEN** 魔力 30，已選橫掃（30），再選猛擊（20）
- **THEN** 猛擊不會選入

### Requirement: 每回合都有卡可出
每回合開始時，玩家魔力 SHALL 至少付得起自己卡池最便宜的卡，因此不會卡在無卡可出。

依據：開局魔力為初始值（80／120／100）；每回合結束回復初始魔力的一半（ROUND-10），回合開始的最低魔力是 40／60／50，三個卡池最便宜的卡都是 10。魔力低於 10 的狀態在正常對局中不會出現。

#### Scenario: 最低魔力仍可出牌（FLOW-12，原 FLOW-G4）
- **WHEN** 戰士魔力為回合開始的最低值 40
- **THEN** 可以選「前進1格」並確認

未加入「跳過回合」：README 與舊程式都沒有此規則；伺服器仍要求每回合出 1～3 張。

### Requirement: 平手畫面
雙方同時歸零時，對局頁 SHALL 顯示「平手！」與「雙方同時倒下，平手！」，並提供再玩一次與返回首頁。

#### Scenario: 顯示平手（FLOW-13）
- **WHEN** 雙方生命都是 0
- **THEN** 顯示平手，按再玩一次進入選角頁

### Requirement: 管理頁角色統計
管理頁的角色勝敗 SHALL 由 Firestore 中 `status == finished` 的對局計算；沒有勝者或勝者不是對局玩家的對局不計入。

#### Scenario: 查看角色勝率（FLOW-11，原 FLOW-G7）
- **WHEN** 有兩場已結束對局：戰士勝法師、盜賊勝戰士
- **THEN** 戰士 50.0%、法師 0.0%、盜賊 100.0%；沒有對局的角色顯示「—」

## Evidence and limits

| 條件 | 證據 | 狀態 |
|---|---|---|
| FLOW-01～11 | `src/__tests__/playerFlow.test.js` | 通過 |
| 勝敗計算（STATS-01～03） | `src/__tests__/characterStats.test.js` | 通過 |
| FLOW-12、FLOW-13 | `src/__tests__/playerFlow.test.js` | 通過 |
| 首頁輸入 ID 帶到選角頁、兩人加入並打一回合 | Chromium 連本機模擬器，桌面與 375×812 各一頁 | 通過 |

- 截圖可見：選角頁標題是深色字配深色背景，不易閱讀。
- 雙方都看得到「執行回合」，同時按下只結算一次（ONLINE-08）。
- 讀碼得出、未實測：管理頁的熱門卡牌仍是固定資料。
- 角色統計需讀取所有已結束對局；Firestore 規則允許已登入者讀 `games`。
