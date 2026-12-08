# game-round

## Purpose

選牌、行動、結算與換回合。本檔描述目前行為；名稱以「缺口」開頭的需求是已知錯誤，不是目標，修正時應改寫。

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

召喚時系統 SHALL 先套用場上的降費效果，再從玩家的石頭自動付出至少等於降費後費用的點數，不找零；飛馬 A002 讓所有牌 -1，駿鷹 A006 讓風屬性 -2，可疊加，最低 0。1、3、6 石頭各算面額，元素石各算 1 點。付不起時 SHALL 拒絕召喚且不改任何資料。付法 SHALL 先選溢付最少的組合，再選元素石最少、顆數最少的組合。

#### Scenario: 石頭不足（ACT-3）

- **WHEN** 玩家石頭總點數小於卡片費用並召喚
- **THEN** 收到「石頭不足」，手牌、場上與石頭不變

#### Scenario: 付款（ACT-3）

- **WHEN** 費用 5 的牌、玩家有 ONE×5 與 SIX×2
- **THEN** 付出 ONE×4 與 SIX×1，剩 ONE×1 與 SIX×1

#### Scenario: 降費（COST-1 至 COST-4）

- **WHEN** 場上有 A002 召喚 D002（費用 5）；場上有 A006 召喚 D002 或 A003（費用 3）；兩張都在場召喚 A003
- **THEN** 分別付 4、5、1、0

#### Scenario: 湊不剛好（ACT-3b）

- **WHEN** 費用 5 的牌、玩家只有 THREE×1 與 SIX×1
- **THEN** 付出 SIX×1，剩 THREE×1

### Requirement: 石頭上限

只有行動階段輪到的玩家 SHALL 能從銀行拿石頭，拿完不得超過上限。上限為 4 顆，元素石也算顆數；場上有赫斯提亞 F001 時為 6 顆。玩家超過上限時，召喚、賣牌、收牌與結束回合 SHALL 被拒絕，直到丟回上限內；未超過上限時 SHALL 不能手動丟石頭，召喚費用只由系統扣一次。

#### Scenario: 拿石頭（ACT-4）

- **WHEN** 選牌階段拿石頭；行動階段非輪到的玩家拿石頭；輪到的玩家連拿 5 顆
- **THEN** 前兩者被拒絕；第 5 顆被拒絕，持有 4 顆

#### Scenario: 不重複扣款（LIMIT-1）

- **WHEN** 玩家未超過上限時手動丟石頭
- **THEN** 被拒絕

#### Scenario: 超過上限（LIMIT-2、LIMIT-3、LIMIT-4）

- **WHEN** 玩家持有 5 顆（含元素石），或場上有 F001 時持有 6 顆
- **THEN** 前者召喚、賣牌、結束回合都被拒絕，丟到 4 顆後恢復；後者不受限

#### Scenario: 單人房（LIMIT-5）

- **WHEN** 單人房玩家超過上限，或場上有降費牌時召喚
- **THEN** 與多人房相同：超過上限被擋，召喚套用降費

### Requirement: 撤銷召喚

把場上的牌收回手牌時，若是本回合召喚的牌，系統 SHALL 退還召喚時付出的石頭；前幾回合召喚的牌 SHALL 不退。

#### Scenario: 本回合召喚（UNDO-1）

- **WHEN** 召喚後在同回合收回
- **THEN** 牌回到手牌，付出的石頭退回

#### Scenario: 前幾回合召喚（UNDO-2）

- **WHEN** 收回前幾回合召喚的牌
- **THEN** 牌回到手牌，石頭不變

### Requirement: 被拒絕的結束不改任何資料

非自己回合按結束時，系統 SHALL 拒絕換人，且不改動該玩家捕捉的牌與手牌。

#### Scenario: 提早結束（ACT-5）

- **WHEN** 非目前輪次的玩家按結束
- **THEN** 操作被拒絕，捕捉的牌與手牌不變

### Requirement: 結算階段不能召喚

召喚 SHALL 只在行動階段進行。

#### Scenario: 結算時召喚（ACT-7）

- **WHEN** 結算階段輪到的玩家召喚手牌
- **THEN** 操作被拒絕，訊息為「只有行動階段可以召喚」

### Requirement: 玩家不能自行改分或翻面

多人服務 SHALL 不提供改分與翻面的方法；分數只由召喚與結算自動計算，翻面標記由分數是否超過 60 推得。

#### Scenario: 呼叫改分或翻面（ACT-6）

- **WHEN** 檢查多人服務是否有 `adjustPlayerScore`、`togglePlayerFlip`
- **THEN** 兩者都不存在，起始 2 分的玩家分數不變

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

### Requirement: 兩條結束結算的路徑規則相同

結算時「回合結束」與「完成結算」SHALL 都要先處理完待處理牌，進下一回合時 SHALL 用同一套換回合規則。

#### Scenario: 有待處理牌時按回合結束（RES-4）

- **WHEN** 玩家場上有未處理的 F006，在結算時按「回合結束」
- **THEN** 操作被拒絕，狀態仍是第 1 回合結算；處理完後全員按「回合結束」進入第 2 回合

#### Scenario: 4 人局市場（RES-5）

- **WHEN** 4 人都按「回合結束」，或都按「完成結算」
- **THEN** 下回合市場都翻出 8 張

### Requirement: 進結算的同一筆寫入列好待處理牌

最後一人結束行動時，系統 SHALL 在把狀態改成結算的同一筆 transaction 內列出每位玩家的待處理牌，並重設所有牌的效果發動標記。

#### Scenario: 訂閱者看到的每個結算狀態（RES-6）

- **WHEN** 玩家場上有 F006 且效果發動標記為 true，兩人依序結束行動
- **THEN** 訂閱者收到的每一筆結算狀態，待處理牌都是 [F006]、發動標記都是 false；此時完成結算被拒絕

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

4 人局 SHALL 能從第 1 回合打到遊戲結束，過程中牌的總數維持 70 張。遊戲在第 10 回合結算完，或有人在回合結算完達到 60 分時結束；結束前每回合市場都補到 8 張。

#### Scenario: 打滿 10 回合（FULL-1）

- **WHEN** 固定牌序下每位玩家每回合賣一張、收一張，付得起就召喚，沒人達到 60 分
- **THEN** 第 1 至 9 回合市場都是 8 張，中途棄牌洗回牌庫，第 10 回合結算完狀態為已結束

#### Scenario: 提前達 60 分（FULL-2）

- **WHEN** 固定牌序下以同樣打法，有人在第 10 回合前的回合結算完達到 60 分
- **THEN** 該回合結算完狀態為已結束，不進下一回合

#### Scenario: 隨機牌序（FULL-3）

- **WHEN** 隨機牌序下以同樣打法打完一局
- **THEN** 只有最後一回合達到結束條件（第 10 回合或 60 分），牌數守恆

### Requirement: 同時操作不重複扣款或複製牌

召喚、收回手牌、拿石頭、丟石頭 SHALL 在對局伺服器依序執行，每個動作讀取、檢查並寫入完成後才處理下一個，同一位玩家同時送出的操作不會重複付款、重複退款、讓牌消失或超過石頭上限。

#### Scenario: 同一張牌同時召喚兩次（CONC-1）

- **WHEN** 同時對同一張小惡魔 F002 送出兩次召喚
- **THEN** 只有一次成功，費用與效果石頭各只算一次

#### Scenario: 同時召喚兩張不同的牌（CONC-2）

- **WHEN** 同時召喚兩張不同的手牌
- **THEN** 兩張都在場上，費用各付一次，牌數不變

#### Scenario: 同時收回同一張牌兩次（CONC-3）

- **WHEN** 同時把同一張剛召喚的牌收回手牌兩次
- **THEN** 只退一次石頭，手牌只有一張

#### Scenario: 持有 3 顆時同時拿兩顆（CONC-4）

- **WHEN** 持有 3 顆石頭時同時送出兩次拿石頭
- **THEN** 只有一次成功，停在上限 4 顆

### Requirement: 結算與回合結束只生效一次

處理結算牌、結束回合、結束結算 SHALL 在對局伺服器依序執行並檢查輪次與待處理牌，重複送出時只有一次生效。

#### Scenario: 同一張結算牌同時處理兩次（CONC-5）

- **WHEN** 同時對同一張結算牌送出兩次處理
- **THEN** 只有一次成功，分數與石頭只變一次，已處理清單只有這張牌

#### Scenario: 同時按兩次回合結束（CONC-6）

- **WHEN** 行動階段輪到的玩家同時送出兩次結束回合
- **THEN** 只有一次成功，輪到下一位，已結束名單只有這位玩家

#### Scenario: 結算時同時按兩次結束結算（CONC-7）

- **WHEN** 處理完結算牌後同時送出兩次結束結算
- **THEN** 只有一次成功，仍在結算階段並輪到下一位

### Requirement: 自動對戰指標

以固定種子自動對戰 200 局時，對局長度、座位公平、召喚多樣性與打法差距 SHALL 落在 `docs/ACCEPTANCE.md` 列的區間內。

#### Scenario: 4 人同打法（SELF-1）

- **WHEN** 4 人用同一種打法自動對戰 200 局
- **THEN** 平均對局長度 7–10 回合；各座位平均分是總平均的 0.8–1.2 倍、勝率 15%–35%；至少 30 種牌被召喚過，單張不超過總召喚數的 10%

#### Scenario: 強打法對隨機打法（SELF-2）

- **WHEN** 2 人自動對戰 200 局，一方召喚最便宜的牌、盡快填滿場上，另一方隨機，座位輪流
- **THEN** 強打法勝率至少 70%

## Evidence and limits

| 需求 | 條件 | 測試檔 | 測試名稱 | 狀態 |
|---|---|---|---|---|
| 蛇形選牌 | DRAFT-1 | `tests/server/current-state.test.ts` | DRAFT-1 %i 人蛇形選牌，每人兩張 | 已驗 |
| 蛇形選牌 | DRAFT-2 | `tests/server/current-state.test.ts` | DRAFT-2 不是自己的輪次不能選牌 | 已驗 |
| 賣牌換石頭 | ACT-1 | `tests/server/current-state.test.ts` | ACT-1 賣出 %s 取得該家族的石頭 | 已驗 |
| 場地上限 | ACT-2 | `tests/server/current-state.test.ts` | ACT-2 場上數量以回合數為上限 | 已驗 |
| 召喚付費 | ACT-3 | `tests/server/current-state.test.ts` | ACT-3 召喚要付卡片費用的石頭；石頭不夠就拒絕且不動任何狀態 | 已驗 |
| 召喚付費 | ACT-3b | `tests/server/current-state.test.ts` | ACT-3b 付款湊不剛好時溢付最少，不找零 | 已驗 |
| 召喚付費 | COST-1..4 | `tests/server/rule-fixes.test.ts` | COST-1 至 COST-4（飛馬、駿鷹降費與疊加） | 已驗 |
| 召喚付費 | — | `src/lib/__tests__/stone-payment.test.ts` | selectStonePayment、applyStonePayment、refundStonePayment | 已驗 |
| 召喚付費 | — | `src/lib/__tests__/card-rules.test.ts` | effectiveSummonCost | 已驗 |
| 石頭上限 | ACT-4 | `tests/server/current-state.test.ts` | ACT-4 只有輪到的玩家能在行動階段拿石頭，最多拿到上限 4 顆 | 已驗 |
| 石頭上限 | LIMIT-1 | `tests/server/rule-fixes.test.ts` | LIMIT-1 未超過上限時不能手動丟石頭（召喚費用由系統扣，不會重複扣） | 已驗 |
| 石頭上限 | LIMIT-2 | `tests/server/rule-fixes.test.ts` | LIMIT-2 超過 4 顆時，召喚、賣牌、結束回合都被擋；丟到 4 顆後恢復 | 已驗 |
| 石頭上限 | LIMIT-3 | `tests/server/rule-fixes.test.ts` | LIMIT-3 屬性石也算顆數 | 已驗 |
| 石頭上限 | LIMIT-4 | `tests/server/rule-fixes.test.ts` | LIMIT-4 場上有赫斯提亞 F001 時上限 6 顆 | 已驗 |
| 石頭上限 | LIMIT-5 | `tests/server/rule-fixes.test.ts` | LIMIT-5 單人房同樣套用石頭上限與降費 | 已驗 |
| 石頭上限 | — | `src/lib/__tests__/card-rules.test.ts` | countStones、stoneLimit、excessStones | 已驗 |
| 撤銷召喚 | UNDO-1 | `tests/server/rule-fixes.test.ts` | UNDO-1 同回合把剛召喚的牌收回手牌，退還付出的石頭 | 已驗 |
| 撤銷召喚 | UNDO-2 | `tests/server/rule-fixes.test.ts` | UNDO-2 前幾回合召喚的牌收回手牌，不退石頭 | 已驗 |
| 被拒絕的結束不改任何資料 | ACT-5 | `tests/server/current-state.test.ts` | ACT-5 非自己回合按結束會被拒絕，捕捉的牌不變 | 已驗 |
| 結算階段不能召喚 | SRV-7 | `tests/server/server-actions.test.ts` | SRV-7 非法行動回傳服務的錯誤訊息：結算階段不能召喚、不是自己的回合不能結束 | 已驗 |
| 玩家不能自行改分或翻面 | ACT-6 | `tests/server/current-state.test.ts` | ACT-6 玩家不能自行改分或翻面：服務沒有這兩個方法，分數不變 | 已驗 |
| 結算待處理牌 | RES-1 | `tests/server/current-state.test.ts` | RES-1 場上都有牌時，列出已實作的結算牌；未處理完不能結束 | 已驗 |
| 空場地與空手牌 | RES-2 | `tests/server/current-state.test.ts` | RES-2 有玩家場上沒牌時，其他人的結算效果照常列出 | 已驗 |
| 空場地與空手牌 | RES-3 | `tests/server/current-state.test.ts` | RES-3 手牌為空時發動小惡魔 F002，牌回到手牌並能結束結算 | 已驗 |
| 兩條結束結算的路徑規則相同 | RES-4 | `tests/server/current-state.test.ts` | RES-4 結算時按「回合結束」（passTurn）也要先處理完待處理的牌 | 已驗 |
| 兩條結束結算的路徑規則相同 | RES-5 | `tests/server/current-state.test.ts` | RES-5 用「回合結束」或「結束結算」進下一回合，市場都補到人數×2 張 | 已驗 |
| 進結算的同一筆寫入列好待處理牌 | RES-6 | `tests/server/current-state.test.ts` | RES-6 進結算的同一筆寫入就列好待處理的牌並重設效果發動標記，不會有「已進結算但沒有待處理牌」的空窗 | 已驗 |
| 換回合 | ROUND-1 | `tests/server/current-state.test.ts` | ROUND-1 全員結束後進下一回合，先手往下一位 | 已驗 |
| 牌庫不足時洗回棄牌 | ROUND-3 | `tests/server/current-state.test.ts` | ROUND-3 牌庫不夠時把棄牌堆洗回牌庫，市場仍補到 8 張 | 已驗 |
| 牌庫不足時洗回棄牌 | ROUND-4 | `tests/server/current-state.test.ts` | ROUND-4 牌庫與棄牌堆都不夠時，選完剩下的牌就結束選牌 | 已驗 |
| 牌庫不足時洗回棄牌 | ROUND-4b | `tests/server/current-state.test.ts` | ROUND-4b 牌庫與棄牌堆都空時，直接進行動階段 | 已驗 |
| 牌庫不足時洗回棄牌 | — | `src/services/__tests__/round-transition.test.ts` | drawCards、locationUpdatesForDraw | 已驗 |
| 4 人完整對局 | FULL-1 | `tests/server/full-game.test.ts` | FULL-1 固定牌序：沒人達 60 分，打滿 10 回合後結束，中途洗回棄牌，牌數守恆 | 已驗 |
| 4 人完整對局 | FULL-2 | `tests/server/full-game.test.ts` | FULL-2 固定牌序：有人達 60 分，該回合結算完就結束，不打到第 10 回合 | 已驗 |
| 4 人完整對局 | FULL-3 | `tests/server/full-game.test.ts` | FULL-3 隨機牌序：依規則在第 10 回合或有人達 60 分時結束，牌數守恆 | 已驗 |
| 同時操作不重複扣款或複製牌 | CONC-1 | `tests/server/rule-fixes.test.ts` | CONC-1 同一張小惡魔 F002（0 費）同時召喚兩次：只成功一次，只拿一次效果石頭 | 已驗 |
| 同時操作不重複扣款或複製牌 | CONC-2 | `tests/server/rule-fixes.test.ts` | CONC-2 同時召喚兩張不同的手牌：兩張都在場上，費用各付一次，沒有牌消失 | 已驗 |
| 同時操作不重複扣款或複製牌 | CONC-3 | `tests/server/rule-fixes.test.ts` | CONC-3 同時收回同一張剛召喚的牌兩次：只退一次石頭，手牌只有一張 | 已驗 |
| 同時操作不重複扣款或複製牌 | CONC-4 | `tests/server/rule-fixes.test.ts` | CONC-4 持有 3 顆時同時拿兩顆：只成功一次，停在上限 4 顆 | 已驗 |
| 結算與回合結束只生效一次 | CONC-5 | `tests/server/server-actions.test.ts` | SRV-10 同一張結算牌同時處理兩次：效果只套用一次 | 已驗 |
| 結算與回合結束只生效一次 | CONC-6 | `tests/server/server-actions.test.ts` | SRV-9 同時按兩次回合結束：只結束一次 | 已驗 |
| 結算與回合結束只生效一次 | CONC-7 | `tests/server/server-actions.test.ts` | SRV-14 結算時同時按兩次結束結算：只結束一次 | 已驗 |
| 自動對戰指標 | SELF-1 | `tests/server/selfplay.test.ts` | SELF-1 4 人同打法：對局長度、座位公平、召喚多樣性落在區間內 | 已驗 |
| 自動對戰指標 | SELF-2 | `tests/server/selfplay.test.ts` | SELF-2 2 人強打法對隨機打法：強打法勝率至少 70%，座位輪流 | 已驗 |

- ROUND-3、ROUND-4、RES-5 直接把狀態設為結算來推進；FULL-1 至 FULL-3 從開局只透過服務方法打完一局，打法固定，不涵蓋各牌效果的選擇。FULL-1、FULL-2 的牌序可重現：開局洗牌期間以固定種子取代測試行程的 `Math.random`，棄牌洗回牌庫時改用依種子與牌內容排序的洗牌（`tests/server/seeded.ts`，由 setup 檔 `tests/server/seeded-reshuffle.ts` 替換抽牌時的洗牌）。
- 降費套用 A002、A006 與擴充牌 DLC_F006（見 `card-effects` 規格）；免費召喚見 `card-effects` 規格。
- 付款組合由系統自動選，玩家不能指定要付哪些石頭。
- 拿石頭與退款不扣減銀行庫存。
- 撤銷召喚不回復召喚當下觸發的效果。
- 原版放逐要付回合數的石頭，目前免費。
- 有牌被退回牌庫時，卡住的回合可能不同，未測。
- `returnFieldCardToHand`、`discardFieldCard` 的回合限制只讀過程式，未測。
