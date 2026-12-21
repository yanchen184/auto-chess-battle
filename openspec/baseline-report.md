# 自走棋現況基線

## 2026-12-21 平衡數值調整

**戰士血量 180→190、法師 130→150、隕石術傷害 45→40（魔力 65 不變）。`node scripts/selfplay.mjs 200` 原本三組對戰有 3 項不及格，改後 3 項都進範圍，原本及格的項目都還在範圍內。卡池與中毒規則沒有動。**

固定種子（`node scripts/selfplay.mjs 200`，每組 200 局）前後對照：

| 指標 | 及格範圍 | 戰士對法師 前→後 | 戰士對盜賊 前→後 | 法師對盜賊 前→後 |
|---|---|---|---|---|
| 前者勝率 | 40%～60% | 54.0% → 53.3% | 46.2% → 46.2% | **39.5% → 52.3%** |
| 先手勝率 | 50%±5% | **56.1% → 54.4%** | 47.3% → 48.9% | 51.8% → 50.8% |
| 平手率 | <10% | 1.0% → 2.5% | 7.0% → 9.0% | 2.5% → 1.5% |
| 回合數中位 | 4～12 | 4 → 5 | 6 → 6 | **3 → 4** |
| 出牌熵 | ≥0.7 | 0.92 → 0.91 | 0.91 → 0.91 | 0.92 → 0.94 |

| 指標 | 及格範圍 | 戰士 前→後 | 法師 前→後 | 盜賊 前→後 |
|---|---|---|---|---|
| 一步前瞻對隨機勝率 | ≥70% | 95.0% → 95.5% | 91.0% → 91.0% | 94.0% → 94.0% |
| 同角色先手勝率 | 50%±5% | 33.7% → 40.9% | 57.7% → 43.4% | 53.9% → 53.9% |
| 同角色平手率 | <10% | 18.5% → 14.5% | 51.5% → 27.5% | 23.0% → 23.0% |
| 同角色回合中位 | 4～12 | 7 → 8 | 3 → 4 | 6 → 6 |

同角色兩列原本就不及格，這次沒有列入目標；法師鏡像平手率從 51.5% 降到 27.5%。

換 5 組種子各跑 200 局（共 1000 局）的結果：

| 指標 | 戰士對法師 | 戰士對盜賊 | 法師對盜賊 |
|---|---|---|---|
| 前者勝率 | 50.7% | 41.4% | 61.6% |
| 先手勝率 | 59.2% | 50.3% | 45.8% |
| 平手率 | 4.4% | 7.1% | 1.0% |
| 回合數中位 | 5 | 6 | 4 |

1000 局下法師對盜賊 61.6%、戰士對法師先手 59.2% 仍在範圍外。

| 試過的組合 | 結果 |
|---|---|
| 法師 145 | 法師對盜賊勝率約 40.8%、中位 3 回合；法師血量在 145 與 150 之間勝率跳 20 個百分點 |
| 盜賊 145 | 戰士對盜賊降到約 37% |
| 刀扇傷害 25→20（戰士 190、法師 150、盜賊 145、隕石 40） | 1000 局全進範圍，但固定種子戰士對盜賊先手 40.2%、法師對盜賊 60.1% 不及格 |
| 戰士 195、法師 150、盜賊 145、刀扇 20、隕石 45 | 固定種子全過，1000 局法師對盜賊 64.2% |
| 火球術 30 或閃電鏈 25 | 戰士對法師先手升到 60%～64% |

戰士對法師的先手優勢在所有數值組合下，1000 局都落在 55%～64%。移動依座位順序結算，座位 1 先移動、先佔格（`src/services/roundEngine.js:143`）；要穩定壓到 50%±5% 需要改規則（同時移動，或每回合輪流先手），這次沒有動。

## 2026-12-08 打磨（平手規則、自對打、UI 對齊）

**平手規則改為：同回合雙方歸零時，比該回合造成的總傷害，多者勝，相同才平手（尊上決定）。新增規則矩陣與不變式測試、headless 自對打、對局頁 1440／390 版面對齊。角色血量與隕石術魔力有調整。**

| 項目 | 內容 | 依據 |
|---|---|---|
| 平手 | `checkGameOver(players, damageDealt)`；`resolveRound` 累計每位玩家打到對手的傷害 | `src/services/roundEngine.js`；測試 TIE-01～04（`src/__tests__/ruleMatrix.test.js`）、伺服器 `server/test/game.test.js` |
| 規則矩陣 | 25 項：平手、移動順序、佔格、出界、魔力扣除與回復、攻擊範圍、朝向對稱 | `src/__tests__/ruleMatrix.test.js` |
| 自對打 | `node scripts/selfplay.mjs 200`；策略在 `src/services/selfPlay.js`（隨機、一步前瞻）、上限 60 回合 | `src/__tests__/selfPlay.test.js` 6 項 |
| 血量 | 戰士 120→180、法師 80→130、盜賊 90→140 | 原數值下法師對盜賊勝率 0.72～0.80、對局 3～5 回合就結束；改後三組對戰落在 0.42～0.64、中位 3～7 回合 |
| 隕石術 | 魔力 50→65 | 法師每回合可連放大範圍高傷害；另一組「血量 180／120／150＋隕石 65」讓法師對盜賊掉到 0.36，捨棄 |
| 對局頁 | 卡牌兩欄、手機確認列固定在底部、棋盤顯示上回合起點與攻擊範圍、戰鬥紀錄 | `CardSelection.js`、`GameBoard.js`、`BattleLog.js`、`Game.js` |

自對打結果（每組 200 局，一步前瞻對一步前瞻；「勝率」只算分出勝負的局）：

| 指標 | 及格範圍 | 戰士對法師 | 戰士對盜賊 | 法師對盜賊 | 結果 |
|---|---|---|---|---|---|
| 前者勝率 | 40%～60% | 54.0% | 46.2% | 39.5% | 法師對盜賊差 0.5 個百分點（200 局標準誤約 3.5 個百分點） |
| 先手勝率 | 50%±5% | 56.1% | 47.3% | 51.8% | 戰士對法師高 1.1 個百分點 |
| 平手率 | <10% | 1.0% | 7.0% | 2.5% | ✅ |
| 回合數中位 | 4～12 | 4 | 6 | 3 | 法師對盜賊偏短 |
| 出牌熵 | ≥0.7 | 0.92 | 0.91 | 0.92 | ✅ |

| 指標 | 及格範圍 | 戰士 | 法師 | 盜賊 | 結果 |
|---|---|---|---|---|---|
| 一步前瞻對隨機勝率 | ≥70% | 95.0% | 91.0% | 94.0% | ✅ |
| 同角色先手勝率 | 50%±5% | 33.7% | 57.7% | 53.9% | 戰士、法師超出 |
| 同角色平手率 | <10% | 18.5% | 51.5% | 23.0% | 三者都超出 |
| 同角色回合數中位 | 4～12 | 7 | 3 | 6 | 法師偏短 |

- 戰士同角色先手只贏 33.7%：移動依座位順序結算，先手先走、後手看到位置再出手的回合佔優。要改結算順序是規則改動，待尊上決定。
- 同角色平手率高：雙方牌組相同、常在同回合互相打出同樣傷害，比傷害後仍相同。法師同角色 51.5%，要再降需改規則（例如比剩餘血量或加延長回合），待尊上決定。

UI 對齊（目標圖與實作同為對局選牌階段，viewport 截圖；容差字級 ≤2px、間距 ≤4px）：

| 尺寸 | 元素 | 目標 | 實作 | 結果 |
|---|---|---|---|---|
| 1440 | 卡牌列 1～3 上緣 y | 256／383／506 | 255／382／509 | ✅ |
| 1440 | 卡牌列 4 | — | — | 不比：目標圖與實作手牌數不同 |
| 390 | 頂欄、狀態列、棋盤、卡牌列、確認列 | — | — | ✅ 全部在容差內 |

| 驗證 | 結果 |
|---|---|
| `CI=true npx react-scripts test --watchAll=false` | ✅ 91／91 |
| `npm run test:server` | ✅ 39／39 |
| `npm run test:lobby`（兩人五回合打完） | ✅ |
| openspec `validate --specs --strict` | ✅ 5／5 |

## 2026-12-08 改用 Cloudflare Worker

**對局伺服器與登入改寫成 `server/` 的 Cloudflare Worker（Durable Object `GameRoom`、`Directory`），身分直接驗大廳票證；Firebase 與 GitHub Pages 的程式、規則、設定全部移除。以下 2026-12-06 以前的段落描述的是 Firebase 版，現況以 `openspec/specs/` 為準。**

## 2026-12-06 部署準備與 PR 檢查

**新增 `ci.yml` 讓 PR 有檢查並已全綠；`deploy.yml` 改 Node 22、`npm ci`、建置前先測試；functions 加 `maxInstances: 10`。未部署、未動正式資料。**

| 項目 | 狀態 | 證據 |
|---|---|---|
| PR 檢查 | 新增 `.github/workflows/ci.yml`（pull_request、push main）：functions 語法、單元測試、模擬器測試、建置；job 20 分鐘、單元 5 分鐘、模擬器 8 分鐘逾時 | GitHub Actions run 47641922000（`58cdbd9`）全綠：單元 43 通過（21 項連線測試略過）、模擬器 21／21、建置成功 |
| `npm ci` 在 Node 22 失敗 | 已修：以 Node 22 內建的 npm 10 重產 `package-lock.json` | 原 lock 由 npm 11 產生，npm 10 回報 `Missing: yaml@2.9.1`（`postcss-load-config` 的選用 peer）；重產後 npm 10、11 的 `npm ci --dry-run` 都通過 |
| Linux 上 Jest 測完不結束 | 已修：`src/setupTests.js` 只在 node 環境補 `MessageChannel`；模擬器測試收尾先登出、`goOffline`、`terminate` 再 `deleteApp` | CI `--detectOpenHandles` 指出 `MESSAGEPORT`（React scheduler，`playerFlow.test.js`）；修正前 CI 測完卡到取消 |
| 前端部署 | `deploy.yml` 觸發條件不變（push main），Node 16 → 22、`npm ci`、先跑測試 | — |
| 線上網址 | 待尊上處理：repo 未啟用 GitHub Pages | `https://yanchen184.github.io/auto-chess-battle/` 與 Pages API 都回 404；`gh-pages` 分支存在 |
| 部署順序 | Blaze → 部署 database、firestore、functions → 才合併 main | 前端改呼叫 callable，規則禁止客戶端寫入對局 |
| 函式實例上限 | `setGlobalOptions({ maxInstances: 10 })` | `functions/index.js` |
| App Check | 未設定 | callable 只檢查 `request.auth` |
| 前端相依套件 | 未升級：`npm audit --omit=dev` 72 項（critical 1、high 22） | 多數來自 `react-scripts`；`firebase` 10.14.1 修正需 13.x、`react-router-dom` 6.x 修正需 7.x、`uuid` 9 修正需 11，皆為大版本 |
| functions 相依套件 | 未升級：8 項 moderate | 修正需 `firebase-admin` 14（`firebase-functions` 7.4.0 的 peer 允許 ^14） |

相依套件大版本升級會改 API，需要另開工作並重跑完整對局驗證。

## 2026-12-06 平手、佔格與剩餘缺口查證

**RULE-G5（平手）、ROUND-G4（走進對手所在格）已修正；FLOW-G4 證明魔力回復後到不了；RULE-G1、G4 查無規則來源，保留並附證據。兩人在模擬器從開局自然打到平手。未部署。**

| 缺口 | 處理 | 依據 |
|---|---|---|
| RULE-G5 | 雙方同時歸零 → `finished`、`winner` 為 null，畫面顯示「平手！」 | 舊程式 `src/firebase/gameService.js` `finishTurn` 的 `alivePlayerIds[0] \|\| null` |
| ROUND-G4 | 不能走進有人的格子，移動依座位順序 | 根因：`resolveRound` 移動前棋盤沒放玩家；舊程式三處移動實作都拒絕有人的格子 |
| FLOW-G4 | 未加「跳過回合」 | 回合結束魔力至少回復初始一半（40／60／50），各角色最便宜的卡 10；跳過回合查無來源，伺服器要求出 1～3 張 |
| RULE-G1 | 已結案（2026-12-09）：README 改為照實際行為描述，每回合看到整個卡池（8／8／9 張）、選 1～3 張；測試改為 RULE-12 | 本作是原創設計，規則以 openspec 為準 |
| RULE-G4 | 已結案（2026-12-09）：毒襲說明改為「對正前方一格與自己所在格造成傷害」，結算不變；測試改為 RULE-11 | 3×3 圖形中心是自己，畫不出前方兩格 |

| 驗證 | 結果 |
|---|---|
| `CI=true npm test` | ✅ 43／43 |
| `CI=true npm run test:emulator` | ✅ 64／64；新增 ONLINE-21：callable 自然打 3 回合到雙方歸零，兩個資料庫都記平手，之後 `executeRound` 被拒 |
| `CI=true PUBLIC_URL=. npm run build`、`node --check functions/index.js`、OpenSpec strict validation | ✅ |
| 瀏覽器：桌面 Alice（戰士）對 375×812 Bob（法師） | ✅ 第 1 回合雙方前進到 (1,2)、(3,2)；第 2 回合 Alice 前進到 (2,2)，Bob 隕石＋火球＋閃電鏈（Alice 10／120）；第 3 回合 Alice 猛擊＋直線斬擊＋橫掃、Bob 火球＋閃電鏈，雙方 0，兩邊都顯示「平手！」；`evidence/draw-match/01～07` |
| 資料庫 | ✅ 見下圖：RTDB `finished`、回合 3、無 `winner`、雙方生命 0；Firestore `games.winner` null；`game_history` 1 筆 winner null |

![平手對局後的資料庫查詢](evidence/draw-match/08-db-evidence.png)

仍是缺口：RULE-G1、G4（規則待尊上決定）；卡牌箭頭圖示沒有依面向轉向。

## 2026-12-06 朝向與魔力回復

**前進改為朝向對手、攻擊與前進同方向、每回合回復一半初始魔力；兩人在模擬器從開局自然打到終局，沒有以管理員身分改資料。RULE-G2、G3、ROUND-G6 已修正。未部署。**

根因：
- RULE-G2：`calculateNewPosition` 讓前進沿 y 軸（玩家 1 往 +y、玩家 2 往 −y），但雙方在 x 軸兩端 (0,2)、(4,2)，前進不會靠近對手。
- RULE-G3：`calculateAttackEffect` 的圖形第 0 列對應玩家 1 的 −y、玩家 2 的 +y，與前進方向相反，也不朝向 x 軸上的對手。
- ROUND-G6：`resolveRound` 沒有回復魔力的步驟；所有卡都要魔力，魔力用完後就不能出牌。

| 規則 | 實作 | 來源 |
|---|---|---|
| 朝向 | 玩家 1 面向 +x、玩家 2 面向 −x；左右沿 y 軸 | 舊程式 `src/utils/gameLogic.js` `calculateMovement`（未被引用） |
| 攻擊圖形 | 3×3 中心是自己所在格，第 0 列是前方一格 | 依卡牌說明推定；舊程式 `calculateAttackEffect` 會再往前推一格，與「正前方一格」「周圍」不符，未採用 |
| 魔力回復 | 每回合結算後 +floor(初始魔力 / 2)，不超過初始魔力，終局回合也回復 | 舊程式 `src/firebase/gameService.js` `finishTurn`；舊程式上限退回 100，改用角色初始魔力 |
| 攻擊紀錄 | 攻擊範圍內自己所在格 `hit` 為 false（原本為 true，傷害本來就不算） | ROUND-12 |

README 只寫「5x5棋盤，玩家從棋盤兩側開始」，沒有朝向與魔力回復的規則；原始設計文件未找到。以上是依舊程式與卡牌說明推定，規則以尊上決定為準。

| 驗證 | 結果 |
|---|---|
| `npm run test:emulator` | ✅ 60／60 通過，其中 5 項是保留的缺口測試（RULE-G1、G4、G5、ROUND-G4、FLOW-G4） |
| ONLINE-10 | ✅ 只用 callable，3 回合打到終局：兩個資料庫 finished、勝者相同，`game_moves` 3 筆、`game_history` 1 筆 |
| ONLINE-20 | ✅ 2 回合後雙方斷線重連，狀態與出牌還原，繼續打到終局 |
| `CI=true PUBLIC_URL=. npm run build`、`node --check functions/index.js`、OpenSpec strict validation | ✅ |
| 瀏覽器：桌面 Alice（戰士）對 375×812 Bob（法師） | ✅ 第 1 回合雙方前進；第 2 回合 Alice 前進＋猛擊＋直線斬擊、Bob 火球；Bob 確認後重新整理，選牌與「已確認」還原，Alice 重新整理只看到 Bob 已準備；第 3 回合 Alice 猛擊獲勝（Alice 50／120、Bob 0／80）；`evidence/natural-match/01～08` |
| 資料庫 | ✅ 見下圖：finished、勝者 Alice、`selectedCards` 不存在、`gameSecrets` 已刪、`game_moves` 3 筆、`game_history` 1 筆 |

![自然對局後的資料庫查詢](evidence/natural-match/09-db-evidence.png)

當時仍是缺口：RULE-G1、G4、G5、ROUND-G4、FLOW-G4；卡牌箭頭圖示沒有依面向轉向。

## 2026-12-06 伺服器權威結算

**建立、加入、選牌與結算改由 Cloud Functions 以管理員身分寫入，客戶端對 `games`、`gameSecrets` 與 Firestore 對局紀錄都沒有寫入權；出牌存在只有本人能讀的 `gameSecrets/{gameId}/{uid}`。ONLINE-G6、G7 與 ROUND-G1～G3 已修正。規則與 functions 未部署。**

根因：
- ONLINE-G6：結算在取得執行權的客戶端計算並寫回雙方資料；規則只能限制「executing 時可寫」，無法驗證寫入內容是否為正確的結算結果。
- ONLINE-G7：`selectedCards` 存在 `games/{gameId}/players/{uid}`，該節點雙方成員都能讀。

| 修正 | 內容 | 證據 |
|---|---|---|
| Callable | `functions/index.js`：`createGame`、`joinGame`、`submitCards`、`executeRound`，玩家身分取自呼叫者 uid | ONLINE-01～15 |
| 私人出牌 | `submitCards` 檢查後寫 `gameSecrets/{gameId}/{uid}`，對局節點只記 `isReady`；結算後刪除 | ONLINE-06、07、11、19 |
| 伺服器結算 | `executeRound` 在 Realtime Database transaction 內以 `src/services/roundEngine.js` 結算，只提交一次；條件不成立不寫入 | ONLINE-07～10、17 |
| 出牌檢查 | 魔力總和、角色卡池、重複、張數、格式 | ROUND-06～08、ONLINE-16 |
| 規則 | Realtime Database `games` 成員可讀、`gameSecrets` 本人可讀，兩者客戶端不可寫；Firestore `games`、`game_moves`、`game_history` 客戶端不可寫 | ONLINE-03、12～14、18 |
| 共用程式 | `npm --prefix functions run sync` 把 `roundEngine.js`、`cards.js`、`characters.js` 複製到 `functions/shared/` | — |

| 驗證 | 結果 |
|---|---|
| `npm run test:emulator`（Auth、Firestore、Realtime Database、Functions 模擬器） | ✅ 56／56 通過，其中 8 項是保留的缺口測試 |
| `CI=true PUBLIC_URL=. npm run build`、`node --check functions/index.js` | ✅ |
| OpenSpec strict validation | ✅ |
| 瀏覽器：兩個 Chromium 頁面（桌面、375×812）連模擬器對局到終局 | ✅ Alice 勝、Bob 敗；`evidence/server-authority/browser-01～04` |
| 重連：Alice 確認後重新整理 | ✅ 自己的選牌與「已確認」還原；Bob 只看到 Alice 已準備 |
| 惡意成員：Bob 以自己的 ID token 打模擬器 REST | ✅ 讀自己出牌 200；讀 Alice 出牌、整個 `gameSecrets` 401；改自己生命、Alice 生命、狀態、出牌全部 401；`evidence/server-authority/browser-06-malicious-member.png` |
| 資料庫 | ✅ 兩個資料庫 finished 且勝者相同；`selectedCards` 不存在；`gameSecrets` 已刪；`game_moves` 2 筆、`game_history` 1 筆；見下圖 |

![伺服器結算後的資料庫查詢](evidence/server-authority/browser-05-db-evidence.png)

瀏覽器終局前以模擬器管理員身分補魔力、把 Bob 生命設為 30 並移到 (0,1)，再由畫面操作打完；原因是 ROUND-G6（魔力不回復）與 RULE-G2、G3（碰不到對手），自然對局到不了終局。

仍是缺口：FLOW-G4、RULE-G1～G5、ROUND-G4、G6（遊戲規則待尊上決定，未改）；`npm audit`、部署流程用 Node 16、線上網址 404。

部署前須知：
- Cloud Functions 需要 Blaze 方案。
- 規則與 functions 須一起部署；只部署規則，前端將無法建立、加入或出牌。
- 以客戶端寫入 `selectedCards`、或玩家 ID 不是 auth uid 的舊對局無法繼續（讀規則得出，未實測）。

## 2026-12-06 權限與流程修正

**兩個資料庫的規則改為以 Firebase Auth uid 限定房間成員；未登入、非成員、冒用身分與選牌階段改寫生命都會被拒。規則檔未部署，正式環境仍是原本的規則。**

| 修正 | 內容 | 證據 |
|---|---|---|
| 玩家身分 | 玩家 ID 取自 auth uid，不再取 localStorage | FLOW-06 |
| Realtime Database 規則 | 根節點不開放；對局只有成員能讀；建立須為座位 1、加入須為座位 2；ready 時只能改自己的選牌與準備狀態；生命、魔力、位置、棋盤、回合數、勝者只在 executing 時能寫 | ONLINE-12～15 |
| Firestore 規則 | 建立者、對手須為本人；成員不能改 `creatorId`、`opponentId`；紀錄只有該局成員能新增 | ONLINE-03、13、15 |
| 模擬器 namespace | 模擬器只對 `demo-auto-chess-default-rtdb` 套用規則；程式與測試改連此 namespace | 修改前負向測試全部被放行 |
| FLOW-G1、G2、G3、G5、G7 | 遊戲 ID 帶到選角頁；登入失敗顯示提示；選牌檢查魔力總和；再玩一次回 `/select`；角色勝率改由已結束對局計算 | FLOW-07～11、STATS-01～03 |

| 驗證 | 結果 |
|---|---|
| 自動測試（Auth、Firestore、Realtime Database 模擬器） | ✅ 53／53 通過，其中 13 項是缺口測試 |
| `CI=true PUBLIC_URL=. npm run build` | ✅ |
| OpenSpec strict validation | ✅ 4／4 |
| 瀏覽器：桌面建立、375×812 從首頁輸入 ID 加入並打一回合 | ✅ 選角頁帶入 ID；兩邊進入回合 1 |
| 資料庫 | ✅ 未帶身分讀取回傳 401；玩家 ID 為兩個匿名 uid；見下圖 |

![模擬器資料庫查詢](evidence/2026-12-06-access-rules-db.png)

當時仍是缺口（ONLINE-G6、G7、ROUND-G1～G3 已於「伺服器權威結算」修正）：
- ONLINE-G6：結算由客戶端執行，成員取得執行權後可改寫雙方資料。
- ONLINE-G7：對手確認後的選牌讀得到。
- FLOW-G4（是否加入跳過回合待決）、RULE-G1～G5、ROUND-G1～G4、G6。
- `npm audit`、部署流程用 Node 16、線上網址 404。

部署前須知：新規則會讓玩家 ID 不是 auth uid 的舊對局無法讀寫（讀規則得出，未實測）。

## 2026-12-06 雙人對戰修正

**本機模擬器上兩人可以從加入打到終局；乾淨副本可以 `npm ci` 並建置。線上網址仍是 404，Realtime Database 規則仍全開。**

| 修正 | 內容 | 證據 |
|---|---|---|
| 全新安裝 | 提交完整鎖檔，固定 TypeScript 4.9.5 | 乾淨副本 `npm ci`、`CI=true PUBLIC_URL=. npm run build` 成功 |
| 第二人加入 | Realtime Database 改用 `/` 路徑；Firestore transaction 搶座位；先寫 Realtime Database 再改 Firestore | ONLINE-04、05 |
| 選牌寫入 | 同上路徑修正 | ONLINE-06 |
| 回合結算 | 棋盤每回合由玩家位置重建；以 transaction 取得執行權，同時執行只結算一次；失敗時回到 ready | ONLINE-07～09 |
| 終局一致 | 兩個資料庫都寫 finished 與勝者 | ONLINE-10 |
| 紀錄權限 | `firestore.rules` 允許新增帶 `gameId` 的 `game_moves`、`game_history`，禁止修改與刪除 | ONLINE-03 |
| 玩家編號 | 依 `seat` 欄位，不再依 `Object.keys` 順序 | ROUND-05 |
| 畫面 | 離開對局頁取消訂閱；下一回合清空選牌；雙方確認後提示可執行；375px 標題單行、卡牌兩欄 | FLOW-03～05、瀏覽器 |
| 本機開發 | `REACT_APP_FIREBASE_EMULATOR=true` 時連模擬器 | README「本機模擬器開發」 |

| 驗證 | 結果 |
|---|---|
| 自動測試（模擬器） | ✅ 44／44 通過，其中 17 項是缺口測試 |
| 瀏覽器：桌面建立、375×812 加入 | ✅ 兩邊都進入 ready |
| 瀏覽器：雙方同時按執行回合 | ✅ 只結算一次 |
| 瀏覽器：已確認後重新整理 | ✅ 準備狀態與回合數還原，對手執行後看到下一回合 |
| 瀏覽器：打到終局 | ✅ 勝方顯示勝利、敗方顯示失敗；資料庫兩邊都是 finished，`game_moves` 4 筆、`game_history` 1 筆 |
| 375px 寬 | ✅ 沒有橫向捲動，頁高由 3249px 降為 2240px |

當時仍是缺口：ONLINE-G6（Realtime Database 規則全開）、FLOW-G1～G5、G7、RULE-G1～G5、ROUND-G1～G4、G6、`npm audit`、部署流程用 Node 16、線上網址 404。`firestore.rules` 的修改未部署。

以下為 2026-12-05 的原始基線。

## 原始基線

程式基準 `96f279a`，驗證日期 2026-12-05。產品程式碼沒有修改。

**當時不能完成雙人對戰：第二位玩家加入就失敗。線上網址是 404，全新安裝後也無法建置。**

### 來源與部署

| 項目 | 結果 |
|---|---|
| 歸屬 | `yanchen184/auto-chess-battle`（private），main 為 `96f279a`（2025-04-08） |
| 線上網址 | README 的 `https://yanchen184.github.io/auto-chess-battle/` 回傳 404 |
| 最後部署紀錄 | `gh-pages` 的 `a1d3bfa`，訊息標示來自 `96f279a`；沒有 Actions 執行紀錄 |
| 部署內容 | CSS 與中文字串和重建結果相同，JS 檔不同；不能確認是同一份產物 |
| 後端與資料庫 | Firebase `j70717-3800e`，使用 Firestore、Realtime Database 與匿名登入 |

其他查過的位置：`auto-chess-battle-v2` 的 GitHub Pages、上述 Firebase 專案的兩個預設網址、`html.yanchen.app` 的 `auto-chess-battle` 與 `auto-chess`、同名的 Vercel 與 Netlify 網址都是 404；同名的 Cloudflare Pages 網址連不上。

無法確認：
- 正式 Firebase 的規則、索引與資料。
- 是否還有其他部署位置。
- 哪個版本是要保留的正式版；本基線以 main 為準。

### 規則與版本差異

| 版本 | 內容 |
|---|---|
| main `96f279a` | v0.2.3；5×5 棋盤、3 名角色、選牌後結算 |
| `origin/fix-resources` | 只比 main 多 favicon 與 logo，未合併 |
| `auto-chess-battle-v2` `ceec4f5` | 已封存；8×8 棋盤的畫面框架，沒有卡牌邏輯與對戰服務 |
| `auto-chess-battle-fixed`、`auto-chess-battle-eslint-fixed` | 已封存的空 repo |

main 內有三套規則實作。畫面實際使用 `src/services/gameService.js` 與 `src/models/{cards,characters}.js`。

README 與現況不符：
- 寫「對戰配對系統」已完成，實際上加入失敗。
- 寫抽 10 張，實際是 8、8、9 張。
- 寫選 3 張，實際 1～3 張都可以。
- 寫攻擊卡有 3×3 範圍，實際範圍依卡牌而異。

### 驗證結果

| 驗證 | 結果 |
|---|---|
| 自動測試 | ✅ 39／39 通過，其中 24 項是缺口測試 |
| 瀏覽器：建立遊戲 | ✅ 顯示「等待對手加入...」 |
| 瀏覽器：第二人加入 | ❌ `invalid key`，停在選角頁 |
| `npm ci` | ❌ 鎖檔與 `package.json` 不同步 |
| `npm install` 後 `npm run build` | ❌ TypeScript 7.0.2 不相容；改用 4.9.5 可以建置 |
| `npm audit --omit=dev`（在副本產生完整鎖檔後） | ❌ 43 個：1 嚴重、23 高、10 中、9 低 |
| OpenSpec strict validation | ✅ 4／4 通過 |

名稱含「缺口」的測試斷言目前的錯誤行為；通過代表錯誤仍在，修正後要改寫。

主要缺口（完整清單在各份 spec）：
1. 加入對局與確認選牌都會失敗（ONLINE-G1、G2）。
2. 即使補上第二位玩家，回合仍會因棋盤遺失或規則拒絕而失敗（ONLINE-G3～G5）。
3. 任何人都能改寫別人的對局（ONLINE-G6）。

### 重跑

需要 Java 21 與 Firebase CLI。在 Git Bash 執行：

```sh
npm install --no-save --no-package-lock --no-audit --no-fund typescript@4.9.5
export CI=true
firebase emulators:exec --config firebase.emulators.json --project demo-auto-chess --only auth,firestore,database "npx react-scripts test --watchAll=false --verbose"
npm run build
npx -y @fission-ai/openspec@2.3.0 validate --specs --strict --no-interactive
```

沒有啟動模擬器時，17 項連線測試會略過。

### 安全操作

- `npm start` 會連正式 Firebase；建立或加入遊戲會寫入正式資料。測試請用上面的模擬器指令。
- 推送或合併到 main、執行 `npm run deploy` 或 `firebase deploy` 都會發佈。
- 本次只寫入本機模擬器，沒有部署，也沒有寫入正式資料。

本次未附資料庫截圖，原因：模擬器在測試後即關閉，資料由測試直接讀回比對。

### 跨遊戲教訓

| 原則 | 本專案證據 | 其他遊戲 |
|---|---|---|
| 從玩家入口測到終局 | 建立成功，第二人加入就失敗 | 記憶翻牌、西洋棋、黑白棋 |
| 部署成功不等於網站可用 | `gh-pages` 有檔案，網址是 404 | 永恆山谷、情書、記憶翻牌、詐賭巫師、西洋棋、黑白棋 |
| 提交完整鎖檔 | 全新安裝取得不相容的 TypeScript | 黑白棋 |
| 同一規則只留一份 | 有三套規則實作 | 西洋棋、情書、永恆山谷 |
| 合法性不能只靠畫面擋 | 結算接受魔力不足與其他角色的卡 | 西洋棋 |
| 測試前確認連到哪個資料庫 | `npm start` 直接連正式環境 | 永恆山谷、海鹽與紙、情書、西洋棋 |
| 用真正的資料庫行為測試 | 空棋盤與 `invalid key` 在模擬器上才會出現 | 未比對 |

### 未驗

- 正式環境的登入、對局與資料。
- 從畫面玩到終局：第二人無法加入。
- Node 16 的部署流程。
- Firefox、Safari 與實體手機。

### 待決

1. 確認 main 是否為要保留的正式版。
2. 決定網站是否重新上線，以及部署位置。
3. 抽牌數與「前方兩格」已於 2026-12-09 依現行程式結案（見上表 RULE-G1、G4）；朝向與魔力回復仍依舊程式推定（見本檔最上方）。
