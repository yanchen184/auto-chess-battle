# game-rules

## Purpose

角色、卡牌、回合結算與勝負。程式基準為 `96f279a` 加上本分支修正。本檔描述目前行為；名稱以「缺口」開頭的需求是已知錯誤，不是目標，修正時應改寫。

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

#### Scenario: 冰霜新星（RULE-05）
- **WHEN** 分別在中央與角落施放
- **THEN** 影響 8 格與 3 格

### Requirement: 回合結算
系統 SHALL 先處理移動再處理攻擊，並扣除魔力與生命。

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
一方生命歸零時，系統 SHALL 結束對局並記錄另一方獲勝。

#### Scenario: 判定勝者（RULE-06）
- **WHEN** 只有一方生命歸零
- **THEN** 另一方獲勝

#### Scenario: 攻擊造成終局（ROUND-03）
- **WHEN** 攻擊使對手生命歸零
- **THEN** 對局狀態為已結束，勝者為攻擊者

### Requirement: 缺口：方向與說明不符
目前的移動與攻擊方向 SHALL 與卡牌說明或對手位置不一致。

#### Scenario: 前進不會靠近對手（RULE-G2）
- **WHEN** 使用前進卡
- **THEN** 玩家上下移動，對手卻在左右兩端

#### Scenario: 前進與攻擊方向相反（RULE-G3）
- **WHEN** 同一位玩家使用前進卡與直線斬擊
- **THEN** 兩者方向相反

#### Scenario: 攻擊距離少一格（RULE-G4）
- **WHEN** 使用說明為「前方兩格」的直線斬擊
- **THEN** 其中一格是自己所在格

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
- **THEN** `executeRound` 拒絕（ONLINE-17）

#### Scenario: 不改動輸入（ROUND-09）
- **WHEN** 結算回合
- **THEN** 傳入的對局資料不變

### Requirement: 缺口：重疊、平手與資源
目前系統 SHALL 允許玩家重疊、沒有平手，也不會回復魔力。

#### Scenario: 玩家重疊（ROUND-G4）
- **WHEN** 先手移動到後手所在格
- **THEN** 兩人重疊，後手的攻擊打不到先手

#### Scenario: 同時歸零（RULE-G5）
- **WHEN** 雙方生命同時歸零
- **THEN** 排序在後的玩家獲勝

#### Scenario: 魔力不回復（ROUND-G6）
- **WHEN** 進入下一回合
- **THEN** 魔力維持不變

#### Scenario: 抽牌數不足（RULE-G1）
- **WHEN** 依說明抽 10 張
- **THEN** 戰士、法師、盜賊分別只有 8、8、9 張

## Evidence and limits

| 條件 | 證據 | 狀態 |
|---|---|---|
| RULE-01～06 | `src/__tests__/gameRules.test.js` | 通過 |
| ROUND-01～09 | `src/__tests__/roundResolution.test.js` | 通過 |
| 原 ROUND-G3 | `src/__tests__/onlineMatch.emulator.test.js` ONLINE-17 | 通過 |
| RULE-G1～G5、ROUND-G4、G6 | 同上兩個檔案 | 缺口已重現 |

- 讀碼得出、未實測：移動 2 格時只檢查終點；「毒襲」的前方兩格也包含自己所在格。
