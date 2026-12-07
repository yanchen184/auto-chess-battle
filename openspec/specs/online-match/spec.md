# online-match

## Purpose

雙人對局的建立、加入、同步與資料權限。程式基準為 `96f279a` 加上本分支修正。本檔描述目前行為。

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
確認選牌 SHALL 經 Cloud Functions `submitCards` 檢查後存進出牌者本人才能讀的 `gameSecrets/{gameId}/{uid}`，對局節點只記 `isReady`；執行回合 SHALL 由 `executeRound` 在 Realtime Database transaction 內以伺服器保存的出牌結算，只結算一次，結果同時寫入 Realtime Database 與 Firestore 紀錄，結算後刪除私人出牌。

#### Scenario: 確認選牌（ONLINE-06）
- **WHEN** 玩家確認選牌
- **THEN** 出牌存進本人的 `gameSecrets` 節點；對局節點只有該玩家 `isReady` 變為 true，沒有 `selectedCards`，對手不受影響

#### Scenario: 一般回合（ONLINE-07）
- **WHEN** 雙方選牌後執行回合
- **THEN** 狀態回到 ready、回合數加 1，`game_moves` 新增 1 筆，`gameSecrets` 刪除

#### Scenario: 同時執行（ONLINE-08）
- **WHEN** 雙方同時按下執行回合
- **THEN** 只有一次成功，回合只結算一次

#### Scenario: 結算條件不成立（ONLINE-09）
- **WHEN** 結算條件不成立時呼叫執行回合
- **THEN** 回傳錯誤，不寫入任何資料，狀態維持 ready

#### Scenario: 打到終局（ONLINE-10）
- **WHEN** 從開局起只用 callable 出牌，不以管理員身分改資料，一路打到一方生命歸零
- **THEN** 兩個資料庫都是 finished 且勝者相同，`game_history` 1 筆、`game_moves` 每回合 1 筆；之後不能再執行回合

#### Scenario: 斷線重連（ONLINE-11）
- **WHEN** 玩家確認選牌後斷線再重新連線
- **THEN** 讀得到自己的出牌與對手的準備狀態；讀取對手出牌被拒

#### Scenario: 對局中途重連後打完（ONLINE-20）
- **WHEN** 打完 2 回合後，一方確認選牌再斷線重連，另一方也斷線重連
- **THEN** 雙方讀到的回合數、位置、生命、魔力與準備狀態和斷線前相同，出牌者讀得到自己的出牌；之後繼續出牌可打到終局

#### Scenario: 伺服器檢查出牌（ONLINE-16）
- **WHEN** 送出魔力不足、屬於其他角色或超過 3 張的出牌
- **THEN** `submitCards` 拒絕且不寫入

#### Scenario: 一方確認不能結算（ONLINE-17）
- **WHEN** 只有一方確認選牌時呼叫執行回合
- **THEN** 回傳錯誤，回合不結算

### Requirement: 資料權限
repo 的規則檔 SHALL 以 Firebase Auth 的 uid 判斷房間成員，所有寫入只經 `functions/index.js` 的 callable（`createGame`、`joinGame`、`submitCards`、`executeRound`）以管理員身分執行。Realtime Database：`games/{gameId}` 只有成員能讀、任何客戶端都不能寫；`gameSecrets/{gameId}/{uid}` 只有該 uid 能讀、不能寫。Firestore：`games`、`game_moves`、`game_history` 登入者可讀，客戶端不能新增、修改或刪除。Callable 以呼叫者的 uid 作為玩家身分，不接受客戶端指定。

#### Scenario: 紀錄權限（ONLINE-03）
- **WHEN** 成員直接新增、修改或刪除對局文件與紀錄
- **THEN** 回傳 `permission-denied`

#### Scenario: 未登入（ONLINE-12）
- **WHEN** 未登入的連線讀寫對局、呼叫 callable 或新增紀錄
- **THEN** 全部被拒

#### Scenario: 非成員（ONLINE-13）
- **WHEN** 已登入但不在房間的玩家讀取對局或出牌、改寫資料、代為出牌或結算
- **THEN** 全部被拒

#### Scenario: 成員直接改寫（ONLINE-14）
- **WHEN** 成員直接改寫對局的任何欄位
- **THEN** 全部被拒，資料不變

#### Scenario: 冒用身分（ONLINE-15）
- **WHEN** 以他人 uid 建立對局或加入對局
- **THEN** 被拒

#### Scenario: 自行宣告執行權（ONLINE-18，原 ONLINE-G6）
- **WHEN** 成員把狀態改為 executing 後寫入對手生命
- **THEN** 被拒，資料不變

#### Scenario: 讀取對手選牌（ONLINE-19，原 ONLINE-G7）
- **WHEN** 對手已確認選牌，另一位成員在 ready 時讀取對手出牌
- **THEN** 被拒；對局節點沒有 `selectedCards`

## Evidence and limits

| 條件 | 證據 | 狀態 |
|---|---|---|
| ONLINE-01～20 | `src/__tests__/onlineMatch.emulator.test.js`（Auth、Firestore、Realtime Database、Functions 模擬器，`npm run test:emulator`） | 通過 |
| 兩人瀏覽器從開局自然打到終局（桌面戰士對 375×812 法師，3 回合），中途雙方重新整理後狀態還原，DB 查詢 | 兩個 Chromium 頁面連本機模擬器，未以管理員身分寫入；`openspec/evidence/natural-match/` | 通過 |
| 惡意成員以自己的 ID token 讀寫被拒 | `openspec/evidence/server-authority/` | 通過 |
| 兩人以匿名 uid 加入並打一回合；未帶身分讀取回傳 401 | `openspec/evidence/2026-12-06-access-rules-db.png` | 通過（改伺服器結算前） |

- 規則檔與 functions 未部署；正式環境 `j70717-3800e` 目前的規則無法確認。部署 Cloud Functions 需要 Blaze 方案；規則與 functions 須一起部署，只部署規則會讓前端無法寫入。
- Realtime Database 模擬器 instance 為 `demo-auto-chess`（`?ns=demo-auto-chess`）。
- 讀規則得出、未實測：玩家 ID 不是 auth uid、或以客戶端寫入 `selectedCards` 的舊對局，套用新規則後無法繼續。
- `openspec/evidence/server-authority/` 的終局截圖是修正朝向與魔力回復之前拍的，當時以模擬器管理員身分補資料才打到終局；自然對局的證據見 `openspec/evidence/natural-match/`。
- ONLINE-09、ONLINE-16 是負向測試，仍以管理員身分先寫入資料，用來構造結算條件不成立與魔力不足的狀態。
- 玩家編號依 `seat` 欄位；沒有 `seat` 的舊對局退回以 `Object.keys` 順序決定。
