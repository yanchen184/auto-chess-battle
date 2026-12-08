# game-rules

## Purpose

角色、卡牌、回合結算與勝負。結算程式在 `src/services/roundEngine.js`，前端與 Worker（`server/src/game.js`）共用。本檔描述目前行為；名稱以「缺口」開頭的需求是已知錯誤，不是目標，修正時應改寫。

## Requirements

### Requirement: 角色與卡池
系統 SHALL 提供戰士（生命 120／魔力 80）、法師（80／120）、盜賊（90／100），並從各自的卡池抽出不重複的卡。

#### Scenario: 角色數值（RULE-01）
- **WHEN** 讀取角色清單
- **THEN** 三名角色的生命與魔力符合上述數值

#### Scenario: 卡池完整（RULE-02）
- **WHEN** 查詢每個卡池中的卡
- **THEN** 每張卡都存在

#### Scenario: 抽牌（RULE-03）
- **WHEN** 盜賊抽牌
- **THEN** 抽到的卡都來自盜賊卡池，而且不重複

### Requirement: 移動與範圍
棋盤為 5×5。玩家 SHALL 不能移出棋盤或移到有人的格子；棋盤外的格子不計入攻擊範圍。

#### Scenario: 不合法的移動（RULE-04）
- **WHEN** 終點在棋盤外或已有人
- **THEN** 移動無效

#### Scenario: 不能走進對手所在格（ROUND-13，原 ROUND-G4）
- **WHEN** 先手的移動終點是後手目前所在格
- **THEN** 移動無效、不扣魔力，雙方不重疊

規則來源：README 沒寫重疊；三份程式（`src/services/gameService.js` 的 `isValidMove`、`7675500` 版的 `src/firebase/gameService.js` 的 `executeMovementCard`「檢查目標位置是否已被佔用」、`src/utils/gameLogic.js` 的 `calculateMovement`）都拒絕移到有人的格子。原缺陷是結算時先手移動當下棋盤上還沒放後手。

#### Scenario: 冰霜新星（RULE-05）
- **WHEN** 分別在中央與角落施放
- **THEN** 影響 8 格與 3 格

### Requirement: 回合結算
系統 SHALL 先處理移動再處理攻擊，並扣除魔力與生命。移動依座位順序逐張處理（玩家 1 的移動卡全部處理完，再處理玩家 2），每張都以當下棋盤檢查終點。

#### Scenario: 移動順序（ROUND-14）
- **WHEN** 雙方都要走進同一格
- **THEN** 玩家 1 先到，玩家 2 的移動無效

#### Scenario: 移動後攻擊（ROUND-01）
- **WHEN** 玩家同時選了移動卡與攻擊卡
- **THEN** 以移動後的位置計算攻擊

#### Scenario: 進入下一回合（ROUND-02）
- **WHEN** 回合結束且雙方都存活
- **THEN** 清空選牌與準備狀態，回合數加 1

#### Scenario: 玩家編號依座位（ROUND-05）
- **WHEN** 同一位建立者的玩家 ID 排序由前變後
- **THEN** 建立者仍是玩家 1，右移卡仍向右

#### Scenario: 人數不足（ROUND-04）
- **WHEN** 只有一位玩家時執行回合
- **THEN** 顯示需要兩名玩家的錯誤

### Requirement: 勝負
一方生命歸零時，系統 SHALL 結束對局並記錄另一方獲勝；雙方同一回合歸零時，比該回合各自造成的總傷害，多者獲勝，相同才平手（`winner` 為 null）。

規則來源：README 只寫「當一方玩家生命值歸零時，遊戲結束，另一方獲勝」。同回合歸零的判定是 2026-12-08 尊上決定（orca 訊息 msg_3e178852b2a9）：「同回合雙方歸零時，比該回合造成的總傷害，多者勝，相同才平手」。舊版 `7675500` 的 `finishTurn` 一律判平手，已不採用。實作：`src/services/roundEngine.js` `checkGameOver(players, damageDealt)`，`damageDealt` 只累計命中對手的傷害；未提供時同時歸零判平手。

#### Scenario: 判定勝者（RULE-06）
- **WHEN** 只有一方生命歸零
- **THEN** 另一方獲勝

#### Scenario: 攻擊造成終局（ROUND-03）
- **WHEN** 攻擊使對手生命歸零
- **THEN** 對局狀態為已結束，勝者為攻擊者

#### Scenario: 同時歸零，傷害多者勝（ROUND-15、TIE-01、TIE-03）
- **WHEN** 同一回合雙方生命都歸零，且一方該回合造成的傷害較多（例：直線斬擊 30 對火球術 35）
- **THEN** 對局結束，造成傷害較多的一方獲勝；比的是造成的傷害，不是剩餘生命

#### Scenario: 同時歸零且傷害相同（RULE-10、ROUND-16、TIE-02）
- **WHEN** 同一回合雙方生命都歸零，且造成的傷害相同
- **THEN** 對局結束、沒有勝者（`winner` 為 null），畫面顯示「平手！」

#### Scenario: 只有一方歸零不看傷害（TIE-04）
- **WHEN** 只有一方生命歸零
- **THEN** 存活者獲勝，不比較傷害

### Requirement: 朝向
玩家 1（座位 1，左側）SHALL 面向右（+x），玩家 2（座位 2，右側）面向左（−x）。前進、後退沿 x 軸；左、右沿 y 軸（y 向下增加，面向右時左手邊是 −y）。攻擊卡 3×3 圖形的中心是自己所在格，第 0 列是面向的前方一格，第 0 欄是左手邊。

規則來源：朝向取自未被引用的舊程式 `src/utils/gameLogic.js` `calculateMovement`。攻擊圖形的擺法是依卡牌說明（猛擊、火球、背刺「正前方一格」，冰霜新星、刀扇「周圍」，橫掃「前方扇形」）推定；舊程式 `calculateAttackEffect` 把圖形整體再往前推一格，會讓「正前方一格」變成前方兩格、「周圍」不含身邊，因此未採用。README 只寫「玩家從棋盤兩側開始」，沒有定義朝向。

#### Scenario: 前進朝向對手（RULE-07，原 RULE-G2）
- **WHEN** 玩家 1、玩家 2 分別使用前進、後退、左、右移動卡
- **THEN** 玩家 1 前進往 +x、玩家 2 前進往 −x；左右依各自面向

#### Scenario: 攻擊與前進同方向（RULE-08，原 RULE-G3）
- **WHEN** 雙方在中央使用猛擊與橫掃
- **THEN** 猛擊打面向的前方一格；橫掃打前方三格與自己所在格

#### Scenario: 從起始位置能打到對手（RULE-09）
- **WHEN** 玩家 1 從 (0,2) 前進 1 格、玩家 2 從 (4,2) 前進 2 格，玩家 1 施放猛擊
- **THEN** 打中 (2,2) 的玩家 2

#### Scenario: 攻擊紀錄不把自己算命中（ROUND-12）
- **WHEN** 攻擊範圍包含自己所在格
- **THEN** 該格在紀錄中 `hit` 為 false，自己不扣血

### Requirement: 魔力回復
每回合結算後，系統 SHALL 讓雙方魔力回復角色初始魔力的一半（無條件捨去），不超過初始魔力；終局回合也回復。

規則來源：`7675500` 版的 `src/firebase/gameService.js` `finishTurn`（註解「回復一半的魔力」）。舊程式以 `player.character?.mana || 100` 當上限，但目前 `character` 欄位是角色 ID 字串，會一律退回 100；本實作改用角色資料的初始魔力（戰士 80 → 每回合 +40、法師 120 → +60、盜賊 100 → +50）。README 沒有寫魔力回復規則。

#### Scenario: 回復一半且不超過上限（ROUND-10，原 ROUND-G6）
- **WHEN** 戰士魔力 5、法師魔力 100 時結束回合
- **THEN** 分別變為 45 與 120；滿魔力的戰士維持 80

#### Scenario: 終局回合也回復（ROUND-11）
- **WHEN** 回合結算後對局結束
- **THEN** 勝者魔力仍依規則回復

### Requirement: 缺口：攻擊距離與說明不符
說明為「前方兩格」的毒襲 SHALL 目前只涵蓋自己所在格與前方一格。

#### Scenario: 攻擊距離少一格（RULE-G4）
- **WHEN** 使用毒襲（說明「對前方兩格造成傷害」，圖形 `[[0,1,0],[0,1,0],[0,0,0]]`）
- **THEN** 打到前方一格與自己所在格

未修正原因（規則未知）：
- 冰霜新星「周圍所有格子」、刀扇的圖形中心是 0，表示 3×3 中心是自己所在格；這種擺法下 3×3 圖形最遠只到前方一格，畫不出「前方兩格」。
- 舊程式 `src/utils/gameLogic.js` 把圖形整體前推一格，毒襲會變成前方一、二格，但猛擊、火球、背刺「正前方一格」會變成前方兩格，冰霜新星不含身邊。兩種擺法都無法讓全部卡牌說明成立。
- 同樣中心為 1 的還有直線斬擊（「正前方直線」）、閃電鏈（「直線」，含身後一格）、隕石術（含左右與自己所在列）。要改成說明的距離，需決定圖形格式或改卡牌資料，原始設計文件未找到。

### Requirement: 出牌條件檢查
`src/services/roundEngine.js` 的出牌檢查 SHALL 拒絕不合法的出牌；`submitCards` 在寫入前、`executeRound` 在雙方都確認後才結算。結算不改動傳入的對局資料。

#### Scenario: 魔力不足（ROUND-06，原 ROUND-G1）
- **WHEN** 出牌的魔力總和超過目前魔力
- **THEN** 拒絕

#### Scenario: 卡牌來源與張數（ROUND-07，原 ROUND-G2）
- **WHEN** 出牌不屬於角色卡池、重複或超過 3 張
- **THEN** 拒絕

#### Scenario: 格式錯誤（ROUND-08）
- **WHEN** 沒有出牌或格式錯誤
- **THEN** 拒絕

#### Scenario: 尚未準備（原 ROUND-G3）
- **WHEN** 有一方尚未確認就執行回合
- **THEN** 伺服器拒絕（`server/test/game.test.js`「人數不足、只有一方確認都不能執行」）

#### Scenario: 不改動輸入（ROUND-09）
- **WHEN** 結算回合
- **THEN** 傳入的對局資料不變

### Requirement: 缺口：抽牌數
說明寫每回合抽 10 張；卡池 SHALL 目前只有 8、8、9 張，抽牌等於拿到整個卡池。

#### Scenario: 抽牌數不足（RULE-G1）
- **WHEN** 依說明抽 10 張
- **THEN** 戰士、法師、盜賊分別只有 8、8、9 張

未修正原因（規則未知）：README 從第一個 commit `b0a6c60` 起就寫「抽取10張」；`src/models/characters.js` 與舊的 `src/models/character.js` 卡池都是 8／8／9，git 歷史沒有更大的卡池。要補到 10 張得新增或分配卡牌（`move_left_2`、`move_right_2` 有定義但不在任何卡池），屬遊戲設計決定；改說明則是改規則。

## Evidence and limits

| 條件 | 證據 | 狀態 |
|---|---|---|
| RULE-01～10 | `src/__tests__/gameRules.test.js` | 通過 |
| ROUND-01～16 | `src/__tests__/roundResolution.test.js` | 通過 |
| 同回合歸零比傷害（TIE-01～04） | `src/__tests__/ruleMatrix.test.js`、`roundResolution.test.js` ROUND-15/16、`server/test/game.test.js`「雙方同時歸零時，該回合造成傷害較多的一方獲勝」「雙方同時歸零且造成傷害相同為平手」 | 通過 |
| L3 規則矩陣、L1 不變量與座位對稱（MATRIX-*、INV-01、SYM-01/02） | `src/__tests__/ruleMatrix.test.js` | 通過 |
| 原 ROUND-G3 | `server/test/game.test.js` | 通過 |
| 自然對局到終局（朝向、魔力回復） | `server/test/game.test.js`「打完一場」；瀏覽器 `tests/lobby/roundtrip.ui.mjs` | 通過 |
| RULE-G1、G4 | `src/__tests__/gameRules.test.js` | 缺口已重現（規則未知，未改） |

- 讀碼得出、未實測：移動 2 格時只檢查終點。
- 卡牌上的方向箭頭仍是 ⬆️⬇️⬅️➡️，沒有依玩家面向轉；說明文字是相對方向，與結算一致。
- 朝向、攻擊圖形擺法與魔力上限是依舊程式與卡牌說明推定，原始設計文件未找到；若尊上另有規則，以尊上為準。
