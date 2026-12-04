# game-round

## Purpose

選牌、行動、結算與換回合。程式基準為 `5cb4b96`。本檔描述目前行為；名稱以「缺口」開頭的需求是已知錯誤，不是目標，修正時應改寫。

## Requirements

### Requirement: 蛇形選牌

選牌階段 SHALL 由先手依序選到最後一位，再反向選回先手，每人共兩張。

#### Scenario: 各人數輪次（DRAFT-1）

- **WHEN** 2、3 或 4 人選完
- **THEN** 每人拿到兩張並進入行動階段

#### Scenario: 搶先選牌（DRAFT-2）

- **WHEN** 非目前輪次的玩家選牌
- **THEN** 操作被拒絕

### Requirement: 賣牌換石頭

賣出本回合捕捉的牌時，系統 SHALL 依家族給石頭：火 1×3 顆、水 3×1 顆、土 1×4 顆、風 1 與 3 各一顆、龍 6×1 顆。

#### Scenario: 賣出五種家族（ACT-1）

- **WHEN** 玩家賣出火、水、土、風或龍
- **THEN** 取得該家族的石頭

### Requirement: 場地上限

系統 SHALL 以目前回合數作為每位玩家的場上牌數上限。

#### Scenario: 第 1 回合召喚第二張（ACT-2）

- **WHEN** 場上已有一張牌
- **THEN** 第二次召喚被拒絕

### Requirement: 缺口：召喚不收費

召喚目前 SHALL 不檢查也不扣除石頭；原版必須付費。

#### Scenario: 沒有石頭（ACT-3）

- **WHEN** 玩家沒有石頭並召喚費用大於 0 的牌
- **THEN** 召喚成功

### Requirement: 缺口：石頭沒有取用限制

系統目前 SHALL 允許玩家隨時從銀行拿石頭，且不限制總數；原版上限為 4 顆。

#### Scenario: 選牌時拿石頭（ACT-4）

- **WHEN** 非目前輪次的玩家連拿 5 顆
- **THEN** 持有 5 顆

### Requirement: 缺口：被拒絕的結束仍清掉捕捉的牌

非自己回合按結束時，系統目前 SHALL 拒絕換人，但已清除該玩家捕捉的牌。

#### Scenario: 提早結束（ACT-5）

- **WHEN** 非目前輪次的玩家按結束
- **THEN** 操作被拒絕，捕捉的牌不在手牌也不在捕捉區

### Requirement: 缺口：翻面先改分再失敗

翻面目前 SHALL 先寫入分數，再因無效欄位丟出錯誤。

#### Scenario: 翻面（ACT-6）

- **WHEN** 起始 2 分的玩家翻面
- **THEN** 分數成為 62，呼叫端收到錯誤

### Requirement: 結算待處理牌

所有玩家場上都有牌時，系統 SHALL 列出已實作的結算牌，並在處理完前拒絕「完成結算」。

#### Scenario: 處理結算牌（RES-1）

- **WHEN** 玩家場上有 F006
- **THEN** 處理前不能完成，處理後可以

### Requirement: 缺口：空場地使結算初始化失敗

任一玩家場上沒牌時，系統目前 SHALL 進入結算但不列出任何人的結算牌。

#### Scenario: 一人場上沒牌（RES-2）

- **WHEN** 最後一人結束行動
- **THEN** 呼叫端收到錯誤，狀態為結算，待處理清單不存在

### Requirement: 缺口：F002 卡住結算

F002 在場且手牌為空時，系統目前 SHALL 無法用「完成結算」離開結算。

#### Scenario: 手牌為空（RES-3）

- **WHEN** 玩家選擇執行或略過 F002
- **THEN** 牌仍待處理，完成結算被拒絕

### Requirement: 缺口：兩條結束結算的路徑規則不同

「回合結束」目前 SHALL 可略過待處理牌，並以人數＋2 翻出下回合市場。

#### Scenario: 略過待處理牌（RES-4）

- **WHEN** 全員在結算時按「回合結束」
- **THEN** 直接進入下一回合

#### Scenario: 4 人局市場（RES-5）

- **WHEN** 4 人都按「回合結束」
- **THEN** 下回合先翻 6 張，第二輪選牌前補到 8 張

### Requirement: 換回合

全員完成結算後，系統 SHALL 進入下一回合，並把先手交給下一位。

#### Scenario: 兩人完成（ROUND-1）

- **WHEN** 兩人都完成第 1 回合結算
- **THEN** 進入第 2 回合，先手為座位 2

### Requirement: 缺口：棄牌不洗回牌庫

牌庫不足時，系統目前 SHALL 不洗回棄牌；原版會洗棄牌堆。

#### Scenario: 4 人局市場張數（ROUND-3）

- **WHEN** 推進到第 9、10 回合
- **THEN** 市場分別為 6 張與 0 張

#### Scenario: 第 9 回合選牌（ROUND-4）

- **WHEN** 4 人依序選牌
- **THEN** 牌選完後無法繼續，停在選牌階段

## Evidence and limits

| 需求 | 條件 | 測試檔 | 測試名稱 | 狀態 |
|---|---|---|---|---|
| 蛇形選牌 | DRAFT-1 | `tests/emulator/current-state.test.ts` | DRAFT-1 %i 人蛇形選牌，每人兩張 | 已驗 |
| 蛇形選牌 | DRAFT-2 | `tests/emulator/current-state.test.ts` | DRAFT-2 不是自己的輪次不能選牌 | 已驗 |
| 賣牌換石頭 | ACT-1 | `tests/emulator/current-state.test.ts` | ACT-1 賣出 %s 取得該家族的石頭 | 已驗 |
| 場地上限 | ACT-2 | `tests/emulator/current-state.test.ts` | ACT-2 場上數量以回合數為上限 | 已驗 |
| 缺口：召喚不收費 | ACT-3 | `tests/emulator/current-state.test.ts` | ACT-3 缺口：沒有石頭也能召喚有費用的牌 | 已驗 |
| 缺口：石頭沒有取用限制 | ACT-4 | `tests/emulator/current-state.test.ts` | ACT-4 缺口：任何人隨時能拿石頭，且可超過 4 顆 | 已驗 |
| 缺口：被拒絕的結束仍清掉捕捉的牌 | ACT-5 | `tests/emulator/current-state.test.ts` | ACT-5 缺口：非自己回合按結束會被拒絕，但捕捉的牌已經不見 | 已驗 |
| 缺口：翻面先改分再失敗 | ACT-6 | `tests/emulator/current-state.test.ts` | ACT-6 缺口：翻面改了分數後才丟出寫入錯誤 | 已驗 |
| 結算待處理牌 | RES-1 | `tests/emulator/current-state.test.ts` | RES-1 場上都有牌時，列出已實作的結算牌；未處理完不能結束 | 已驗 |
| 缺口：空場地使結算初始化失敗 | RES-2 | `tests/emulator/current-state.test.ts` | RES-2 缺口：任一玩家場上沒牌，所有人的結算效果都不會列出 | 已驗 |
| 缺口：F002 卡住結算 | RES-3 | `tests/emulator/current-state.test.ts` | RES-3 缺口：場上有小惡魔 F002 且手牌為空時，無法結束結算 | 已驗 |
| 缺口：兩條結束結算的路徑規則不同 | RES-4 | `tests/emulator/current-state.test.ts` | RES-4 缺口：結算時按「回合結束」（passTurn）可略過待處理的牌直接進下一回合 | 已驗 |
| 缺口：兩條結束結算的路徑規則不同 | RES-5 | `tests/emulator/current-state.test.ts` | RES-5 缺口：4 人局用「回合結束」結束結算，下回合先翻 6 張，第二輪選牌前才補到 8 張 | 已驗 |
| 換回合 | ROUND-1 | `tests/emulator/current-state.test.ts` | ROUND-1 全員結束後進下一回合，先手往下一位 | 已驗 |
| 缺口：棄牌不洗回牌庫 | ROUND-3 | `tests/emulator/current-state.test.ts` | ROUND-3 缺口：4 人局第 9 回合市場只剩 6 張，第 10 回合沒有牌 | 已驗 |
| 缺口：棄牌不洗回牌庫 | ROUND-4 | `tests/emulator/current-state.test.ts` | ROUND-4 缺口：4 人局第 9 回合牌不夠選，選牌卡住 | 已驗 |

- ROUND-3、ROUND-4、RES-5 直接把狀態設為結算來推進，沒有完整打完前面的回合。
- 有牌被退回牌庫時，卡住的回合可能不同，未測。
- `returnFieldCardToHand`、`discardFieldCard` 的回合限制只讀過程式，未測。
