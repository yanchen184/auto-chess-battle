# online-match

## Purpose

雙人對局的建立、加入、同步與資料權限。程式基準為 `96f279a` 加上本分支修正。本檔描述目前行為；名稱以「缺口」開頭的需求是已知錯誤，不是目標，修正時應改寫。

## Requirements

### Requirement: 建立與加入條件
系統 SHALL 在 Firestore 與 Realtime Database 建立對局，並拒絕加入不存在或自己的對局。

#### Scenario: 建立對局（ONLINE-01）
- **WHEN** 玩家建立對局
- **THEN** 兩個資料庫都有紀錄，建立者為座位 1，在 (0,2)

#### Scenario: 不可加入（ONLINE-02）
- **WHEN** 玩家加入不存在的對局或自己的對局
- **THEN** 顯示對應錯誤

### Requirement: 第二位玩家加入
第二位玩家 SHALL 能以遊戲 ID 加入等待中的對局，兩個資料庫同時進入 ready；座位以 Firestore transaction 搶占，只有一人能成為對手。

#### Scenario: 加入對局（ONLINE-04）
- **WHEN** 第二位玩家以正確 ID 加入
- **THEN** Firestore 與 Realtime Database 都是 ready，加入者為座位 2，在 (4,2)

#### Scenario: 第三人與重新加入（ONLINE-05）
- **WHEN** 第三位玩家加入已開始的對局，或原本的加入者再次加入
- **THEN** 第三位玩家收到「遊戲已開始或已結束」；原加入者回到對局，對局狀態不變

### Requirement: 選牌與回合結算
確認選牌 SHALL 只寫入該玩家的欄位；執行回合 SHALL 只結算一次，結果同時寫入 Realtime Database 與 Firestore 紀錄。

#### Scenario: 確認選牌（ONLINE-06）
- **WHEN** 玩家確認選牌
- **THEN** 該玩家的 `selectedCards` 與 `isReady` 更新，對手不受影響

#### Scenario: 一般回合（ONLINE-07）
- **WHEN** 雙方選牌後執行回合
- **THEN** 狀態回到 ready、回合數加 1，`game_moves` 新增 1 筆

#### Scenario: 同時執行（ONLINE-08）
- **WHEN** 雙方同時按下執行回合
- **THEN** 只有一次成功，回合只結算一次

#### Scenario: 結算失敗可重試（ONLINE-09）
- **WHEN** 結算途中拋出錯誤
- **THEN** 狀態回到 ready，可以再次執行

#### Scenario: 打到終局（ONLINE-10）
- **WHEN** 從加入一路打到一方生命歸零
- **THEN** 兩個資料庫都是 finished 且勝者相同，`game_history` 1 筆、`game_moves` 每回合 1 筆；之後不能再執行回合

#### Scenario: 斷線重連（ONLINE-11）
- **WHEN** 玩家斷線期間對手確認選牌，之後重新連線
- **THEN** 讀到對手的選牌與準備狀態

### Requirement: 資料權限
repo 的 Firestore 規則檔 SHALL 禁止刪除對局文件；`game_moves` 與 `game_history` 只允許新增帶 `gameId` 的文件，不允許修改或刪除。

#### Scenario: 權限（ONLINE-03）
- **WHEN** 刪除對局文件、新增沒有 `gameId` 的紀錄，或修改、刪除紀錄
- **THEN** 回傳 `permission-denied`；新增帶 `gameId` 的紀錄成功

### Requirement: 缺口：可改寫他人對局
目前 Realtime Database 規則 SHALL 允許任何人改寫對局狀態。

#### Scenario: 改寫他人生命（ONLINE-G6）
- **WHEN** 未登入的連線把建立者生命改為 1
- **THEN** 寫入成功

## Evidence and limits

| 條件 | 證據 | 狀態 |
|---|---|---|
| ONLINE-01～11 | `src/__tests__/onlineMatch.emulator.test.js` | 通過 |
| ONLINE-G6 | 同上 | 缺口已重現 |
| 兩人從加入打到終局、重新整理後還原、雙方同時執行回合 | 兩個 Chromium 頁面（桌面與 375×812）連本機模擬器 | 通過 |

- 測試使用 repo 的規則檔；`firestore.rules` 的新增規則尚未部署，正式環境是否相同無法確認。
- 玩家編號依 `seat` 欄位；沒有 `seat` 的舊對局退回以 `Object.keys` 順序決定。
