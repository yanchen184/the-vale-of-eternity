# card-effects

## Purpose

70 張基本牌的自動效果。程式基準為 `5cb4b96`。本檔描述目前行為；名稱以「缺口」開頭的需求是已知錯誤，不是目標，修正時應改寫。

## Requirements

### Requirement: 自動效果範圍

系統 SHALL 只自動執行標為已實作的效果，其餘由玩家手動調整。

#### Scenario: 盤點基本牌（CARD-1）

- **WHEN** 檢查 70 張基本牌
- **THEN** 14 張有已實作的效果，56 張沒有

### Requirement: 免費召喚（FREE_SUMMON）

召喚龍蛋 D001 時，系統 SHALL 棄掉龍蛋並免費召喚玩家選的 1 張手牌龍卡；召喚幼年森靈 E001 時，系統 SHALL 棄掉玩家選的 1 張手牌並免費召喚另 1 張手牌。免費召喚不付石頭，被免費召喚的牌的即時效果照常執行，可以接著觸發下一次免費召喚。被免費召喚的牌本身也有免費召喚時，只有整條連鎖能完成的牌才是可選目標（fr:365–367、art:52）；選牌視窗與召喚檢查使用同一份判斷。

#### Scenario: 龍蛋免費召喚龍卡（FREE-1）

- **WHEN** 手牌有龍蛋 D001 與龍卡 D002，召喚龍蛋並選 D002
- **THEN** 龍蛋進棄牌堆，D002 上場，石頭只扣龍蛋的費用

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

- **WHEN** 免費召喚上場的牌在同一回合收回手牌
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
| 免費召喚 | FREE-1 | `tests/emulator/rule-fixes.test.ts` | FREE-1 龍蛋 D001：棄掉龍蛋，免費召喚手牌的龍卡 D002，不付石頭 | 已驗 |
| 龍蛋手牌沒有龍卡時的處理 | FREE-2 | `tests/emulator/rule-fixes.test.ts` | FREE-2 龍蛋 D001 手牌沒有龍卡：基本版與擴充版都不能召喚，狀態不變 | 已驗 |
| 免費召喚 | FREE-3 | `tests/emulator/rule-fixes.test.ts` | FREE-3 幼年森靈 E001：棄 1 張手牌，免費召喚另 1 張；沒選擇時拒絕且不改狀態 | 已驗 |
| 免費召喚 | FREE-4 | `tests/emulator/rule-fixes.test.ts` | FREE-4 幼年森靈 E001 免費召喚龍蛋 D001，龍蛋接著免費召喚龍卡 | 已驗 |
| 免費召喚 | FREE-5 | `tests/emulator/rule-fixes.test.ts` | FREE-5 免費召喚上場的牌同回合收回手牌，不退石頭 | 已驗 |
| 免費召喚 | FREE-6 | `tests/emulator/rule-fixes.test.ts` | FREE-6 幼年森靈 E001 免費召喚龍蛋 D001 但手牌沒有龍卡：拒絕且不改狀態；手牌只剩兩張龍蛋時不能召喚 | 已驗 |
| 固定費用 | COST-5 | `tests/emulator/rule-fixes.test.ts` | COST-5 貝爾芬格 DLC_F006 在場時火屬性固定付 1：0 費的赫斯提亞 F001 也付 1 | 已驗 |
| 固定費用 | COST-6 | `tests/emulator/rule-fixes.test.ts` | COST-6 貝爾芬格與飛馬同在場，伊夫利特 F007 仍付 1，不再 -1 | 已驗 |
| 固定費用 | COST-7 | `tests/emulator/rule-fixes.test.ts` | COST-7 貝爾芬格不影響非火屬性：D002 費用 5，飛馬 -1 → 4 | 已驗 |

規則來源（行號為規則書純文字檔的行）：

- 基本版規則書（法文）：召喚時執行即時效果（fr:255、fr:290）；即時效果無法完整執行時不能召喚，例如沒有水屬性牌可棄就不能召喚 Molosse de Braise（fr:365–367）；條件不成立時效果不發動，例如不能棄牌就不獲得（fr:377–378）；牌的效果優先於規則（fr:380）。
- 擴充版規則書（英文）：即時效果任何一部分無法執行就不能召喚（art:52，Pyro 範例 art:53–55）；固定費用不受降費影響，貝爾芬格在場時火屬性牌一律付 1，赫斯提亞也付 1，飛馬不再降（art:56–58）；龍蛋、曼德拉草的效果會棄掉自己（art:66–67）。
- [Vale of Eternity Wiki：Dragon Egg](https://valeofeternity.wiki.gg/wiki/Dragon_Egg)：手牌沒有其他龍卡就不能召喚龍蛋；龍蛋召喚後立刻棄掉，不占場地；把龍卡的費用降為 3。[BGG 討論串](https://boardgamegeek.com/thread/3263599/aeris-recover-question-solved)也把手牌沒有可召喚龍卡時的龍蛋列為不能召喚。

限制：

- 龍蛋 D001 的牌面費用未定：資料為 0 費，Wiki 只寫龍卡費用降為 3，沒有寫龍蛋本身印的費用；目前龍卡仍免費召喚。需對照實體牌面。
- 70 張牌的費用、分數與效果文字未逐張對照實體牌。
- 14 張已實作的效果未逐張驗證結果是否符合原版。
