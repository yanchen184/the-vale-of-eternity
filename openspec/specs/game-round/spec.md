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

### Requirement: 召喚付費

召喚時系統 SHALL 從玩家的石頭自動付出至少等於卡片費用的點數，不找零；1、3、6 石頭各算面額，元素石各算 1 點。付不起時 SHALL 拒絕召喚且不改任何資料。付法 SHALL 先選溢付最少的組合，再選元素石最少、顆數最少的組合。

#### Scenario: 石頭不足（ACT-3）

- **WHEN** 玩家石頭總點數小於卡片費用並召喚
- **THEN** 收到「石頭不足」，手牌、場上與石頭不變

#### Scenario: 付款（ACT-3）

- **WHEN** 費用 5 的牌、玩家有 ONE×5 與 SIX×2
- **THEN** 付出 ONE×4 與 SIX×1，剩 ONE×1 與 SIX×1

#### Scenario: 湊不剛好（ACT-3b）

- **WHEN** 費用 5 的牌、玩家只有 THREE×1 與 SIX×1
- **THEN** 付出 SIX×1，剩 THREE×1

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

### Requirement: 空場地與空手牌

玩家場上或手牌沒有牌時，結算 SHALL 照常進行。

#### Scenario: 一人場上沒牌（RES-2）

- **WHEN** 最後一人結束行動
- **THEN** 狀態為結算，其他玩家的結算牌照常列出，全員完成後進下一回合

#### Scenario: 手牌為空時發動 F002（RES-3）

- **WHEN** 玩家發動 F002
- **THEN** F002 回到手牌，可以完成結算

### Requirement: 缺口：兩條結束結算的路徑規則不同

「回合結束」目前 SHALL 可略過待處理牌。兩條路徑進下一回合時 SHALL 用同一套換回合規則。

#### Scenario: 略過待處理牌（RES-4）

- **WHEN** 全員在結算時按「回合結束」
- **THEN** 直接進入下一回合

#### Scenario: 4 人局市場（RES-5）

- **WHEN** 4 人都按「回合結束」，或都按「完成結算」
- **THEN** 下回合市場都翻出 8 張

### Requirement: 換回合

全員完成結算後，系統 SHALL 進入下一回合，並把先手交給下一位。

#### Scenario: 兩人完成（ROUND-1）

- **WHEN** 兩人都完成第 1 回合結算
- **THEN** 進入第 2 回合，先手為座位 2

### Requirement: 牌庫不足時洗回棄牌

翻市場或第二輪補牌時牌庫不足，系統 SHALL 把棄牌堆洗好接在牌庫底下再翻。兩者合計仍不足時，SHALL 翻出能翻的張數；市場的牌選完就結束選牌，市場為空則直接進入行動階段。

#### Scenario: 牌庫 3 張、棄牌 10 張（ROUND-3）

- **WHEN** 4 人局進下一回合
- **THEN** 市場 8 張，前 3 張是原牌庫的牌，牌庫剩 5 張，棄牌堆清空

#### Scenario: 只剩 6 張牌（ROUND-4）

- **WHEN** 4 人依序選牌
- **THEN** 選完 6 張後進入行動階段

#### Scenario: 沒有牌（ROUND-4b）

- **WHEN** 牌庫與棄牌堆都空時進下一回合
- **THEN** 直接進入行動階段

### Requirement: 4 人完整對局

4 人局 SHALL 能從第 1 回合打到第 10 回合結束，過程中牌的總數維持 70 張。

#### Scenario: 打完一局（FULL-1）

- **WHEN** 每位玩家每回合賣一張、收一張，付得起就召喚
- **THEN** 第 1 至 9 回合市場都是 8 張，第 10 回合結束後狀態為已結束

## Evidence and limits

| 需求 | 條件 | 測試檔 | 測試名稱 | 狀態 |
|---|---|---|---|---|
| 蛇形選牌 | DRAFT-1 | `tests/emulator/current-state.test.ts` | DRAFT-1 %i 人蛇形選牌，每人兩張 | 已驗 |
| 蛇形選牌 | DRAFT-2 | `tests/emulator/current-state.test.ts` | DRAFT-2 不是自己的輪次不能選牌 | 已驗 |
| 賣牌換石頭 | ACT-1 | `tests/emulator/current-state.test.ts` | ACT-1 賣出 %s 取得該家族的石頭 | 已驗 |
| 場地上限 | ACT-2 | `tests/emulator/current-state.test.ts` | ACT-2 場上數量以回合數為上限 | 已驗 |
| 召喚付費 | ACT-3 | `tests/emulator/current-state.test.ts` | ACT-3 召喚要付卡片費用的石頭；石頭不夠就拒絕且不動任何狀態 | 已驗 |
| 召喚付費 | ACT-3b | `tests/emulator/current-state.test.ts` | ACT-3b 付款湊不剛好時溢付最少，不找零 | 已驗 |
| 召喚付費 | — | `src/lib/__tests__/stone-payment.test.ts` | selectStonePayment、applyStonePayment | 已驗 |
| 缺口：石頭沒有取用限制 | ACT-4 | `tests/emulator/current-state.test.ts` | ACT-4 缺口：任何人隨時能拿石頭，且可超過 4 顆 | 已驗 |
| 缺口：被拒絕的結束仍清掉捕捉的牌 | ACT-5 | `tests/emulator/current-state.test.ts` | ACT-5 缺口：非自己回合按結束會被拒絕，但捕捉的牌已經不見 | 已驗 |
| 缺口：翻面先改分再失敗 | ACT-6 | `tests/emulator/current-state.test.ts` | ACT-6 缺口：翻面改了分數後才丟出寫入錯誤 | 已驗 |
| 結算待處理牌 | RES-1 | `tests/emulator/current-state.test.ts` | RES-1 場上都有牌時，列出已實作的結算牌；未處理完不能結束 | 已驗 |
| 空場地與空手牌 | RES-2 | `tests/emulator/current-state.test.ts` | RES-2 有玩家場上沒牌時，其他人的結算效果照常列出 | 已驗 |
| 空場地與空手牌 | RES-3 | `tests/emulator/current-state.test.ts` | RES-3 手牌為空時發動小惡魔 F002，牌回到手牌並能結束結算 | 已驗 |
| 缺口：兩條結束結算的路徑規則不同 | RES-4 | `tests/emulator/current-state.test.ts` | RES-4 缺口：結算時按「回合結束」（passTurn）可略過待處理的牌直接進下一回合 | 已驗 |
| 缺口：兩條結束結算的路徑規則不同 | RES-5 | `tests/emulator/current-state.test.ts` | RES-5 用「回合結束」或「結束結算」進下一回合，市場都補到人數×2 張 | 已驗 |
| 換回合 | ROUND-1 | `tests/emulator/current-state.test.ts` | ROUND-1 全員結束後進下一回合，先手往下一位 | 已驗 |
| 牌庫不足時洗回棄牌 | ROUND-3 | `tests/emulator/current-state.test.ts` | ROUND-3 牌庫不夠時把棄牌堆洗回牌庫，市場仍補到 8 張 | 已驗 |
| 牌庫不足時洗回棄牌 | ROUND-4 | `tests/emulator/current-state.test.ts` | ROUND-4 牌庫與棄牌堆都不夠時，選完剩下的牌就結束選牌 | 已驗 |
| 牌庫不足時洗回棄牌 | ROUND-4b | `tests/emulator/current-state.test.ts` | ROUND-4b 牌庫與棄牌堆都空時，直接進行動階段 | 已驗 |
| 牌庫不足時洗回棄牌 | — | `src/services/__tests__/round-transition.test.ts` | drawCards、locationUpdatesForDraw | 已驗 |
| 4 人完整對局 | FULL-1 | `tests/emulator/full-game.test.ts` | FULL-1 打滿 10 回合後結束，牌數守恆，召喚有扣石頭 | 已驗 |

- ROUND-3、ROUND-4、RES-5 直接把狀態設為結算來推進；FULL-1 從開局只透過服務方法打完一局，打法固定，不涵蓋各牌效果的選擇。
- 降低召喚費用的效果在多人召喚付款中沒有套用，未測。
- 有牌被退回牌庫時，卡住的回合可能不同，未測。
- `returnFieldCardToHand`、`discardFieldCard` 的回合限制只讀過程式，未測。
