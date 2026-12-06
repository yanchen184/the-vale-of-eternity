# card-effects

## Purpose

70 張基本牌的自動效果。程式基準為 `5cb4b96`。本檔描述目前行為；名稱以「缺口」開頭的需求是已知錯誤，不是目標，修正時應改寫。

## Requirements

### Requirement: 自動效果範圍

單人模式 SHALL 只自動執行標為已實作的效果。多人模式的分數 SHALL 只由服務方法在召喚與結算的交易內依 `src/lib/card-scoring.ts` 計算，玩家沒有改分或翻面的方法；翻面標記由分數是否超過 60 推得。

#### Scenario: 盤點基本牌（CARD-1）

- **WHEN** 檢查 70 張基本牌的 `isImplemented` 標記
- **THEN** 14 張有已實作的效果，56 張沒有

#### Scenario: 召喚即時效果由伺服器計分（UNDO-3、EFF-1）

- **WHEN** 召喚潮汐龍 D002，或場上有水、火屬性牌時召喚永恆龍 D010
- **THEN** 分數各加 5、12，呼叫端不傳入分數

#### Scenario: 玩家不能改分或翻面（ACT-6、SRV-6）

- **WHEN** 直接模式呼叫服務，或伺服器模式經 `gameAction` 送出 `adjustPlayerScore`、`togglePlayerFlip`
- **THEN** 服務沒有這兩個方法；`gameAction` 回 `invalid-argument`，分數不變

### Requirement: 撤銷召喚

只有本回合召喚、且尚未結算過即時效果或場上永久效果的牌 SHALL 能收回手牌並退還付出的石頭。

#### Scenario: 前幾回合召喚的牌（UNDO-2）

- **WHEN** 收回前一回合召喚的牌
- **THEN** 被拒絕，訊息為「只能撤銷本回合召喚的牌」，牌留在場上

#### Scenario: 已結算效果的牌（UNDO-3、FREE-5b）

- **WHEN** 收回已自動計分的 D002（包含由龍蛋免費召喚的）
- **THEN** 被拒絕，訊息為「已結算召喚效果的牌不能撤銷」，分數與石頭不變

### Requirement: 免費召喚（FREE_SUMMON）

召喚龍蛋 D001 時，系統 SHALL 棄掉龍蛋並免費召喚玩家選的 1 張手牌龍卡；召喚幼年森靈 E001 時，系統 SHALL 棄掉玩家選的 1 張手牌並免費召喚另 1 張手牌。免費召喚不付石頭，被免費召喚的牌的即時效果照常執行，可以接著觸發下一次免費召喚。被免費召喚的牌本身也有免費召喚時，只有整條連鎖能完成的牌才是可選目標（fr:365–367、art:52）；選牌視窗與召喚檢查使用同一份判斷。

#### Scenario: 龍蛋免費召喚龍卡（FREE-1）

- **WHEN** 手牌有龍蛋 D001 與龍卡 D002，召喚龍蛋並選 D002
- **THEN** 龍蛋進棄牌堆，D002 上場，石頭只扣龍蛋的費用 3

#### Scenario: 幼年森靈棄 1 召 1（FREE-3）

- **WHEN** 召喚幼年森靈 E001，選 1 張手牌棄掉、另 1 張免費召喚
- **THEN** 棄掉的牌進棄牌堆，另 1 張上場且不付石頭
- **WHEN** 沒有選要棄或要召喚的牌
- **THEN** 召喚被拒絕，房間狀態不變

#### Scenario: 連鎖免費召喚（FREE-4）

- **WHEN** 幼年森靈 E001 免費召喚龍蛋 D001，龍蛋再選手牌龍卡
- **THEN** 龍卡也免費上場

#### Scenario: 連鎖無法完成的目標不能選（FREE-6）

- **WHEN** 幼年森靈 E001 要免費召喚龍蛋 D001，但棄牌後手牌沒有龍卡
- **THEN** 龍蛋不在可選目標中，送出此選擇被拒絕，房間狀態不變
- **WHEN** 手牌只有兩張龍蛋時召喚幼年森靈
- **THEN** 沒有能完成的選法，召喚被拒絕

#### Scenario: 收回免費召喚的牌不退石頭（FREE-5）

- **WHEN** 免費召喚上場、沒有自動結算效果的天空龍 D007 在同一回合收回手牌
- **THEN** 不退任何石頭

### Requirement: 龍蛋手牌沒有龍卡時的處理

龍蛋 D001 手牌沒有龍卡（或免費召喚無法完成）時，系統 SHALL 拒絕召喚，基本版與擴充版相同，狀態不變。

#### Scenario: 手牌沒有龍卡（FREE-2）

- **WHEN** 手牌沒有龍卡時召喚龍蛋 D001
- **THEN** 召喚被拒絕，龍蛋留在手牌，場上與石頭不變

### Requirement: 固定費用（貝爾芬格 DLC_F006）

貝爾芬格 DLC_F006 在場時，系統 SHALL 讓擁有者的火屬性牌固定付 1 顆石頭，不受其他降費影響；非火屬性牌照常套用降費。

#### Scenario: 0 費火牌也付 1（COST-5）

- **WHEN** 貝爾芬格在場時召喚 0 費的赫斯提亞 F001
- **THEN** 付 1 顆石頭

#### Scenario: 飛馬不再降火牌（COST-6）

- **WHEN** 貝爾芬格與飛馬同在場時召喚伊夫利特 F007
- **THEN** 付 1 顆石頭

#### Scenario: 非火屬性照常降費（COST-7）

- **WHEN** 貝爾芬格與飛馬同在場時召喚費用 5 的 D002
- **THEN** 付 4 顆石頭

## Evidence and limits

| 需求 | 條件 | 測試檔 | 測試名稱 | 狀態 |
|---|---|---|---|---|
| 自動效果範圍 | CARD-1 | `tests/emulator/current-state.test.ts` | CARD-1 70 張牌中只有 14 張有標為已實作的效果 | 已驗 |
| 自動效果範圍 | UNDO-3 | `tests/emulator/rule-fixes.test.ts` | UNDO-3 已結算即時效果的牌不能收回，分數與石頭不變 | 已驗 |
| 自動效果範圍 | EFF-1 | `tests/emulator/rule-fixes.test.ts` | EFF-1 永恆龍 D010 由伺服器自動計分：場上水、火、龍 3 個家族得 12 分 | 已驗 |
| 自動效果範圍 | ACT-6 | `tests/emulator/current-state.test.ts` | ACT-6 玩家不能自行改分或翻面：服務沒有這兩個方法，分數不變 | 已驗 |
| 自動效果範圍 | SRV-6 | `tests/emulator/server/server-actions.test.ts` | SRV-6 白名單以外的方法與格式錯誤的參數被拒 | 已驗 |
| 自動效果範圍 | 逐張計分 | `src/lib/__tests__/card-scoring.test.ts` | 35 項：即時、召喚觸發、結算效果、費用與龍卡棄牌屬性 | 已驗 |
| 撤銷召喚 | UNDO-2 | `tests/emulator/rule-fixes.test.ts` | UNDO-2 前幾回合召喚的牌不能收回手牌 | 已驗 |
| 撤銷召喚 | FREE-5b | `tests/emulator/rule-fixes.test.ts` | FREE-5b 免費召喚的龍卡已結算即時效果：得分且不能收回 | 已驗 |
| 免費召喚 | FREE-1 | `tests/emulator/rule-fixes.test.ts` | FREE-1 龍蛋 D001：付龍蛋費用 3，棄掉龍蛋，免費召喚手牌的龍卡 D002 | 已驗 |
| 龍蛋手牌沒有龍卡時的處理 | FREE-2 | `tests/emulator/rule-fixes.test.ts` | FREE-2 龍蛋 D001 手牌沒有龍卡：基本版與擴充版都不能召喚，狀態不變 | 已驗 |
| 免費召喚 | FREE-3 | `tests/emulator/rule-fixes.test.ts` | FREE-3 幼年森靈 E001：棄 1 張手牌，免費召喚另 1 張；沒選擇時拒絕且不改狀態 | 已驗 |
| 免費召喚 | FREE-4 | `tests/emulator/rule-fixes.test.ts` | FREE-4 幼年森靈 E001 免費召喚龍蛋 D001，龍蛋接著免費召喚龍卡 | 已驗 |
| 免費召喚 | FREE-5 | `tests/emulator/rule-fixes.test.ts` | FREE-5 免費召喚上場、沒有自動即時效果的牌同回合收回手牌，不退石頭 | 已驗 |
| 免費召喚 | FREE-6 | `tests/emulator/rule-fixes.test.ts` | FREE-6 幼年森靈 E001 免費召喚龍蛋 D001 但手牌沒有龍卡：拒絕且不改狀態；手牌只剩兩張龍蛋時不能召喚 | 已驗 |
| 固定費用 | COST-5 | `tests/emulator/rule-fixes.test.ts` | COST-5 貝爾芬格 DLC_F006 在場時火屬性固定付 1：0 費的赫斯提亞 F001 也付 1 | 已驗 |
| 固定費用 | COST-6 | `tests/emulator/rule-fixes.test.ts` | COST-6 貝爾芬格與飛馬同在場，伊夫利特 F007 仍付 1，不再 -1 | 已驗 |
| 固定費用 | COST-7 | `tests/emulator/rule-fixes.test.ts` | COST-7 貝爾芬格不影響非火屬性：D002 費用 5，飛馬 -1 → 4 | 已驗 |

規則來源（行號為規則書純文字檔的行）：

- 基本版規則書（法文）：召喚時執行即時效果（fr:255、fr:290）；即時效果無法完整執行時不能召喚，例如沒有水屬性牌可棄就不能召喚 Molosse de Braise（fr:365–367）；條件不成立時效果不發動，例如不能棄牌就不獲得（fr:377–378）；牌的效果優先於規則（fr:380）。
- 擴充版規則書（英文）：即時效果任何一部分無法執行就不能召喚（art:52，Pyro 範例 art:53–55）；固定費用不受降費影響，貝爾芬格在場時火屬性牌一律付 1，赫斯提亞也付 1，飛馬不再降（art:56–58）；龍蛋、曼德拉草的效果會棄掉自己（art:66–67）。
- [Vale of Eternity Wiki：Dragon Egg](https://valeofeternity.wiki.gg/wiki/Dragon_Egg)：手牌沒有其他龍卡就不能召喚龍蛋；龍蛋召喚後立刻棄掉，不占場地；把龍卡的費用降為 3。[BGG 討論串](https://boardgamegeek.com/thread/3263599/aeris-recover-question-solved)也把手牌沒有可召喚龍卡時的龍蛋列為不能召喚。

- [Vale of Eternity Wiki：Korean Cards](https://valeofeternity.wiki.gg/wiki/Korean_Cards)：70 張基本牌的費用與效果文字。依此修正 F002、F003 為 0 費，E004 為 6 費，A001、A015、W009、D001 為 3 費；D003～D006 棄牌對象依序為水、火、風、土；D010 為每個家族 4 分。

多人模式自動計分的牌（`src/lib/card-scoring.ts`）：

| 類型 | 牌 |
|---|---|
| 召喚即時效果 | F002 F003 F004 F007 F008 F010 F015、W001 W004 W009 W011 W013 W015、E004 E013 E014 E015 E016、A002 A003 A004 A006 A007 A013 A014 A015、D002～D006 D009 D010 |
| 結算效果 | F005 F006 F009、W003 W005 W008 W014、E008 E009、A001 A009 A010 A011 A012 |
| 召喚其他牌時觸發 | F011 W002 W012 E006 A007 |

限制：

- 需要玩家選擇的效果尚未自動結算，這些牌只執行其中不需選擇的部分：F013、F014、W007、W010、W011（指定玩家棄龍）、E003、E005、E007、E010、E011、E012、A005、A008、D003～D006（指定玩家棄牌）、D007、D008。
- 即時效果以免費召喚全部完成後的場上計算。
- 降低石頭價值的效果不套用在付款上。
- DLC 牌與擴充版神器不在自動計分範圍。
- 拿石頭、收回場上牌、拿棄牌堆的牌、切換區域加成仍是開放給玩家的手動功能。
- 牌面依據為 Wiki 牌表，未對照實體牌。
