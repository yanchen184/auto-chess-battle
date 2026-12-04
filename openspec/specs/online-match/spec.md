# online-match

## Purpose

雙人對局的建立、加入、同步與資料權限。程式基準為 `96f279a`。本檔描述目前行為；名稱以「缺口」開頭的需求是已知錯誤，不是目標，修正時應改寫。

## Requirements

### Requirement: 建立與加入條件
系統 SHALL 在 Firestore 與 Realtime Database 建立對局，並拒絕加入不存在或自己的對局。

#### Scenario: 建立對局（ONLINE-01）
- **WHEN** 玩家建立對局
- **THEN** 兩個資料庫都有紀錄，建立者在 (0,2)

#### Scenario: 不可加入（ONLINE-02）
- **WHEN** 玩家加入不存在的對局或自己的對局
- **THEN** 顯示對應錯誤

### Requirement: 資料權限
repo 的規則檔 SHALL 禁止刪除對局文件，也禁止寫入 `game_moves` 與 `game_history`。

#### Scenario: 禁止的操作（ONLINE-03）
- **WHEN** 刪除對局文件或寫入這兩個集合
- **THEN** 回傳 `permission-denied`

### Requirement: 缺口：兩人無法開始對局
目前第二位玩家加入 SHALL 失敗，且該對局不能再加入。

#### Scenario: 加入對局（ONLINE-G1）
- **WHEN** 第二位玩家以正確 ID 加入
- **THEN** 出現 `invalid key`；Firestore 為 ready，Realtime Database 仍為 waiting 且只有建立者

#### Scenario: 確認選牌（ONLINE-G2）
- **WHEN** 測試補上第二位玩家後確認選牌
- **THEN** 出現 `invalid key`，選牌沒有存入

### Requirement: 缺口：回合狀態不完整
目前執行回合 SHALL 因棋盤遺失或規則拒絕而失敗。

#### Scenario: 空棋盤（ONLINE-G3）
- **WHEN** 測試補上第二位玩家後執行回合
- **THEN** 因資料庫沒有棋盤而失敗，狀態停在 executing

#### Scenario: 回合紀錄被拒絕（ONLINE-G4）
- **WHEN** 測試再補上完整棋盤後執行一般回合
- **THEN** 回合已結算，但操作回傳 `permission-denied`

#### Scenario: 終局狀態不一致（ONLINE-G5）
- **WHEN** 同樣條件下對局結束
- **THEN** Firestore 為 finished，Realtime Database 停在 executing

### Requirement: 缺口：可改寫他人對局
目前 Realtime Database 規則 SHALL 允許任何人改寫對局狀態。

#### Scenario: 改寫他人生命（ONLINE-G6）
- **WHEN** 未登入的連線把建立者生命改為 1
- **THEN** 寫入成功

## Evidence and limits

| 條件 | 證據 | 狀態 |
|---|---|---|
| ONLINE-01～03 | `src/__tests__/onlineMatch.emulator.test.js` | 通過 |
| ONLINE-G1～G6 | 同上 | 缺口已重現 |
| ONLINE-G1 | 兩個 Chromium 頁面連本機模擬器 | 缺口已重現 |

- 測試使用 repo 的規則檔；正式環境的規則是否相同，無法確認。
