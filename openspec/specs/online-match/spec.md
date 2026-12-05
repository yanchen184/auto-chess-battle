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
repo 的規則檔 SHALL 以 Firebase Auth 的 uid 判斷房間成員。Realtime Database 根節點不開放讀寫；對局只有成員能讀；建立時建立者須為座位 1，加入時加入者須為座位 2 且只能加入 waiting 的對局。選牌階段（ready）成員只能改自己的 `selectedCards` 與 `isReady`；玩家生命、魔力、位置、棋盤、回合數與勝者只在 executing 時能寫。Firestore 的對局建立者與對手須為本人，成員之後不能改動 `creatorId`、`opponentId`；`game_moves`、`game_history` 只有該局成員能新增，不能修改或刪除；對局文件不能刪除。

#### Scenario: 紀錄權限（ONLINE-03）
- **WHEN** 刪除對局文件、新增沒有 `gameId` 或指向不存在對局的紀錄，或修改、刪除紀錄
- **THEN** 回傳 `permission-denied`；成員新增帶 `gameId` 的紀錄成功

#### Scenario: 未登入（ONLINE-12）
- **WHEN** 未登入的連線讀寫對局、建立對局或新增紀錄
- **THEN** 全部被拒

#### Scenario: 非成員（ONLINE-13）
- **WHEN** 已登入但不在房間的玩家讀取對局或對手選牌、改寫生命或狀態、新增紀錄
- **THEN** 全部被拒

#### Scenario: 選牌階段（ONLINE-14）
- **WHEN** 成員在 ready 時改對手欄位、自己的生命／魔力／位置、回合數、勝者或棋盤
- **THEN** 全部被拒，資料不變

#### Scenario: 冒用身分（ONLINE-15）
- **WHEN** 以他人 uid 建立對局或加入對局
- **THEN** 兩個資料庫都拒絕

### Requirement: 缺口：結算由客戶端執行
結算 SHALL 目前由取得執行權的客戶端寫入雙方結果；規則只能限制寫入時機，不能驗證結算內容。

#### Scenario: 執行中改寫對手（ONLINE-G6）
- **WHEN** 成員把狀態改為 executing 後寫入對手生命 1
- **THEN** 寫入成功

### Requirement: 缺口：對手選牌可讀
選牌 SHALL 目前存在雙方都能讀的對局節點，確認後對手讀得到。

#### Scenario: 讀取對手選牌（ONLINE-G7）
- **WHEN** 對手已確認選牌，另一位成員在 ready 時讀取
- **THEN** 讀得到對手的 `selectedCards`

## Evidence and limits

| 條件 | 證據 | 狀態 |
|---|---|---|
| ONLINE-01～15 | `src/__tests__/onlineMatch.emulator.test.js`（Auth、Firestore、Realtime Database 模擬器） | 通過 |
| ONLINE-G6、G7 | 同上 | 缺口已重現 |
| 兩人以匿名 uid 加入並打一回合；未帶身分讀取回傳 401 | 兩個 Chromium 頁面連本機模擬器；`openspec/evidence/2026-12-06-access-rules-db.png` | 通過 |

- 規則檔未部署；正式環境 `j70717-3800e` 目前的規則無法確認。
- Realtime Database 模擬器只對 `<projectId>-default-rtdb` 套用 `database.rules.json`，程式與測試連 `demo-auto-chess-default-rtdb`。
- 成員取得執行權後，可在同一次 executing 內改寫雙方資料（ONLINE-G6）；要完全防止須改由伺服器結算。
- 執行中斷時，狀態可由成員從 executing 改回 ready（ONLINE-09）。
- 讀規則得出、未實測：玩家 ID 不是 auth uid 的舊對局，套用新規則後無法讀寫。
- 玩家編號依 `seat` 欄位；沒有 `seat` 的舊對局退回以 `Object.keys` 順序決定。
