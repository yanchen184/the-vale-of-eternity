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

### Requirement: 需要玩家選擇的效果

召喚 W010、E005、E011、D007，或結算 F013、F014、W007、E003、E007、E010、E012 時，系統 SHALL 先讓玩家選擇，再把選擇和召喚或結算一起送出，並依牌面驗證選擇：不合法的選擇拒絕且不改狀態；即時效果無法完整執行時不能召喚（fr:365–367）；結算效果無法執行時不列入待處理（fr:377–378）。

#### Scenario: 棄手牌得分（CHOICE-1）

- **WHEN** 召喚 E005 並選 1 張手牌
- **THEN** 該牌進棄牌堆，得到其費用的分數；沒選或選了不在手上的牌時拒絕且不改狀態

#### Scenario: 沒有可選的牌時不能召喚（CHOICE-2）

- **WHEN** 場上沒有其他牌時召喚 D007
- **THEN** 召喚被拒絕

#### Scenario: 選項不能重複（CHOICE-3）

- **WHEN** 召喚 W010 選了兩個相同的選項
- **THEN** 召喚被拒絕且不改狀態

#### Scenario: 不能指定自己（CHOICE-5）

- **WHEN** 結算 E003 時指定自己
- **THEN** 拒絕且分數不變

#### Scenario: 結算效果無法執行時可以直接結束（CHOICE-8）

- **WHEN** 手牌是空的時進入結算，場上有 E010
- **THEN** E010 不列入待處理，玩家可以直接結束結算

#### Scenario: 畫面取消不送出（CHOICE-UI-1、CHOICE-UI-2）

- **WHEN** 玩家在選擇視窗按取消召喚或返回
- **THEN** 不送出任何動作，手牌、分數不變；結算時回到結算確認

### Requirement: 每張牌每個時機都有處理方式

基礎牌庫 70 張的每個時機（即時、結算、永久、召喚觸發）SHALL 對到一種處理方式：自動結算、玩家選擇、免費召喚或收回手牌；沒有自動處理的部分 SHALL 列在 `UNIMPLEMENTED_EFFECTS`。

#### Scenario: 規則矩陣（MATRIX-1）

- **WHEN** 對照 70 張牌的時機與程式中自動、選擇、免費召喚、收回的清單
- **THEN** 矩陣剛好 70 張，每張至少一個時機，各清單對得上，`UNIMPLEMENTED_EFFECTS` 是空的

### Requirement: 獵人指定玩家棄牌

召喚 W011、D003～D006 時，系統 SHALL 讓召喚者指定 1 位場上有指定屬性牌的玩家（可指定自己；W011 龍、D003 水、D004 火、D005 風、D006 土），並計入 7／8 分。被指定的玩家該屬性牌只有 1 張時直接棄進棄牌堆；2 張以上時進入等待（`hunterDiscard`），只有被指定的玩家能選要棄的那張，等待中其他遊戲動作一律拒絕；`GAME_CONFIG.TURN_TIME_LIMIT`（60 秒）內未選時，伺服器自動棄第一張。所有玩家場上都沒有該屬性的牌時不能召喚，指定場上沒有該屬性牌的玩家時拒絕且不改狀態。

#### Scenario: 指定對手棄龍（CHOICE-11）

- **WHEN** 對手場上只有 D002 一張龍時召喚 W011 並指定對手
- **THEN** 自己得 7 分，D002 從對手場上進棄牌堆；場上都沒有龍時召喚被拒絕；指定場上沒有龍的玩家時被拒絕

#### Scenario: 被指定的玩家自己選（CHOICE-11a、CHOICE-11c）

- **WHEN** 被指定的玩家（對手或自己）場上有 2 張龍
- **THEN** 進入等待，召喚者不能結束回合也不能替對方選；被指定的玩家選 1 張後棄掉該張並解除等待

#### Scenario: 逾時自動棄第一張（CHOICE-11b）

- **WHEN** 等待中的期限到了被指定的玩家仍未選
- **THEN** 伺服器棄掉第一張候選牌並解除等待；期限前不動

### Requirement: 精靈發動場上所有結算效果

召喚 A005 時，系統 SHALL 把自己場上其他可發動的結算效果列為待處理，讓玩家在行動階段依自己選的順序逐張發動；待處理清單處理完前不能結束回合；沒有可發動的結算效果時直接結束。焦炎龍 D008 複製 A005 時效果相同。

#### Scenario: 召喚後發動場上 W008（CHOICE-12）

- **WHEN** 場上有 W008 時召喚 A005
- **THEN** W008 列為待處理，結束回合被拒絕；發動 W008 後得 1 顆 3 點石，才能結束回合

#### Scenario: 沒有可發動的結算效果（CHOICE-13）

- **WHEN** 場上沒有其他牌時召喚 A005
- **THEN** 不留待處理，可以直接結束回合

#### Scenario: 焦炎龍複製精靈（CHOICE-14）

- **WHEN** 場上有 W008 與 A005 時召喚 D008 並複製 A005
- **THEN** W008 列為待處理，發動後得 1 顆 3 點石

### Requirement: 牌面文字對齊 Wiki 牌表

基本牌 70 張與擴充 28 張的中文牌面文字（`descriptionTw`）SHALL 與 Wiki 牌表一致；擴充 28 張的屬性與印刷費用也 SHALL 與 Wiki 牌表一致，依屬性分組的清單與每張牌的屬性一致。

#### Scenario: 基本牌文字（TEXT-1）

- **WHEN** 逐張比對 70 張基本牌的中文牌面文字與 Wiki 韓文牌表的翻譯
- **THEN** 70 張全部相同

#### Scenario: 擴充牌屬性、費用與文字（TEXT-2）

- **WHEN** 逐張比對 28 張擴充牌的屬性、費用、中文牌面文字與 Wiki 擴充牌表的翻譯
- **THEN** 28 張全部相同；荷魯斯 DLC_D001 與洛基 DLC_D002 是風屬性，Pyro DLC_D005 與 Deepdive DLC_D006 是龍屬性

### Requirement: 牌庫時機欄位對齊牌面

牌庫資料每張牌效果的時機欄位（`trigger`）SHALL 與 Wiki 牌表一致：程式在結算階段發動的牌（`CARDS_WITH_ACTIVE_EFFECT`）效果標為結算（ON_SCORE），收回手牌的 W004、E004、A015 只有收回效果標為結算。結算確認視窗依這個欄位找出要顯示的效果。

#### Scenario: 結算效果的時機（TIMING-1）

- **WHEN** 讀取 `CARDS_WITH_ACTIVE_EFFECT` 中除 F002 與收回牌以外的每張牌
- **THEN** 有時機的效果含結算，且不含召喚時、永久

#### Scenario: 收回牌的時機（TIMING-2）

- **WHEN** 讀取 W004、E004、A015
- **THEN** 各只有一個收回效果，時機為結算

## Evidence and limits

| 需求 | 條件 | 測試檔 | 測試名稱 | 狀態 |
|---|---|---|---|---|
| 自動效果範圍 | CARD-1 | `tests/server/current-state.test.ts` | CARD-1 70 張牌中只有 14 張有標為已實作的效果 | 已驗 |
| 自動效果範圍 | UNDO-3 | `tests/server/rule-fixes.test.ts` | UNDO-3 已結算即時效果的牌不能收回，分數與石頭不變 | 已驗 |
| 自動效果範圍 | EFF-1 | `tests/server/rule-fixes.test.ts` | EFF-1 永恆龍 D010 由伺服器自動計分：場上水、火、龍 3 個家族得 12 分 | 已驗 |
| 自動效果範圍 | ACT-6 | `tests/server/current-state.test.ts` | ACT-6 玩家不能自行改分或翻面：服務沒有這兩個方法，分數不變 | 已驗 |
| 自動效果範圍 | SRV-6 | `tests/server/server-actions.test.ts` | SRV-6 白名單以外的方法與格式錯誤的參數被拒 | 已驗 |
| 自動效果範圍 | 逐張計分 | `src/lib/__tests__/card-scoring.test.ts` | 35 項：即時、召喚觸發、結算效果、費用與龍卡棄牌屬性 | 已驗 |
| 撤銷召喚 | UNDO-2 | `tests/server/rule-fixes.test.ts` | UNDO-2 前幾回合召喚的牌不能收回手牌 | 已驗 |
| 撤銷召喚 | FREE-5b | `tests/server/rule-fixes.test.ts` | FREE-5b 免費召喚的龍卡已結算即時效果：得分且不能收回 | 已驗 |
| 免費召喚 | FREE-1 | `tests/server/rule-fixes.test.ts` | FREE-1 龍蛋 D001：付龍蛋費用 3，棄掉龍蛋，免費召喚手牌的龍卡 D002 | 已驗 |
| 龍蛋手牌沒有龍卡時的處理 | FREE-2 | `tests/server/rule-fixes.test.ts` | FREE-2 龍蛋 D001 手牌沒有龍卡：基本版與擴充版都不能召喚，狀態不變 | 已驗 |
| 免費召喚 | FREE-3 | `tests/server/rule-fixes.test.ts` | FREE-3 幼年森靈 E001：棄 1 張手牌，免費召喚另 1 張；沒選擇時拒絕且不改狀態 | 已驗 |
| 免費召喚 | FREE-4 | `tests/server/rule-fixes.test.ts` | FREE-4 幼年森靈 E001 免費召喚龍蛋 D001，龍蛋接著免費召喚龍卡 | 已驗 |
| 免費召喚 | FREE-5 | `tests/server/rule-fixes.test.ts` | FREE-5 免費召喚上場、沒有自動即時效果的牌同回合收回手牌，不退石頭 | 已驗 |
| 免費召喚 | FREE-6 | `tests/server/rule-fixes.test.ts` | FREE-6 幼年森靈 E001 免費召喚龍蛋 D001 但手牌沒有龍卡：拒絕且不改狀態；手牌只剩兩張龍蛋時不能召喚 | 已驗 |
| 固定費用 | COST-5 | `tests/server/rule-fixes.test.ts` | COST-5 貝爾芬格 DLC_F006 在場時火屬性固定付 1：0 費的赫斯提亞 F001 也付 1 | 已驗 |
| 固定費用 | COST-6 | `tests/server/rule-fixes.test.ts` | COST-6 貝爾芬格與飛馬同在場，伊夫利特 F007 仍付 1，不再 -1 | 已驗 |
| 固定費用 | COST-7 | `tests/server/rule-fixes.test.ts` | COST-7 貝爾芬格不影響非火屬性：D002 費用 5，飛馬 -1 → 4 | 已驗 |
| 選擇效果 | CHOICE-1 | `tests/server/choice-effects.test.ts` | CHOICE-1 E005 棄 1 張手牌得到其費用的分數；沒選或選了不在手上的牌時拒絕且不改狀態 | 已驗 |
| 選擇效果 | CHOICE-2 | `tests/server/choice-effects.test.ts` | CHOICE-2 D007 收回另 1 張場上牌得到其費用的分數；場上沒有其他牌時不能召喚 | 已驗 |
| 選擇效果 | CHOICE-3 | `tests/server/choice-effects.test.ts` | CHOICE-3 W010 選兩個不同選項：抽 1 張、得 4 分；重複選項拒絕 | 已驗 |
| 選擇效果 | CHOICE-4 | `tests/server/choice-effects.test.ts` | CHOICE-4 選擇格式不正確時拒絕 | 已驗 |
| 選擇效果 | CHOICE-5 | `tests/server/choice-effects.test.ts` | CHOICE-5 E003 從指定對手奪 1 分；指定自己時拒絕且不改狀態 | 已驗 |
| 選擇效果 | CHOICE-6 | `tests/server/choice-effects.test.ts` | CHOICE-6 E007 失去 2 分換 1 顆 6 點石；分數不足的選項拒絕 | 已驗 |
| 選擇效果 | CHOICE-7 | `tests/server/choice-effects.test.ts` | CHOICE-7 E012 從棄牌堆拿回 1 張土屬性牌 | 已驗 |
| 選擇效果 | CHOICE-8 | `tests/server/choice-effects.test.ts` | CHOICE-8 E010 手牌是空的時不列入待處理，可以直接結束結算 | 已驗 |
| 選擇效果 | CHOICE-UI-1 | `tests/server/choice.ui.ts` | CHOICE-UI-1 召喚 E005：視窗列出手牌，取消不送出；選 1 張費用 2 的牌棄掉後得 2 分 | 已驗 |
| 選擇效果 | CHOICE-UI-2 | `tests/server/choice.ui.ts` | CHOICE-UI-2 結算 E003：返回會回到結算確認；選對手後奪 1 分 | 已驗 |
| 獵人指定玩家棄牌 | CHOICE-11 | `tests/server/choice-effects.test.ts` | CHOICE-11 W011 召喚者指定對手；對手只有 1 張龍時直接棄掉並得 7 分；場上沒有龍時不能召喚 | 已驗 |
| 獵人指定玩家棄牌 | CHOICE-11a | `tests/server/choice-effects.test.ts` | CHOICE-11a 被指定的玩家有 2 張以上時進入等待，由該玩家自己選；等待中召喚者不能行動 | 已驗 |
| 獵人指定玩家棄牌 | CHOICE-11b | `tests/server/choice-effects.test.ts` | CHOICE-11b 被指定的玩家逾時（含斷線）時自動棄第一張，未到期不動 | 已驗 |
| 獵人指定玩家棄牌 | CHOICE-11c | `tests/server/choice-effects.test.ts` | CHOICE-11c 指定自己且自己有 2 張以上時，同樣由自己選 | 已驗 |
| 獵人指定玩家棄牌 | 逐張驗證 | `src/lib/__tests__/choice-effects.test.ts` | 獵人：指定玩家棄掉場上 1 張指定屬性的牌（6 項） | 已驗 |
| 精靈發動場上所有結算效果 | CHOICE-12 | `tests/server/choice-effects.test.ts` | CHOICE-12 A005 召喚後在行動階段發動場上 W008 的結算效果，處理完前不能結束回合 | 已驗 |
| 精靈發動場上所有結算效果 | CHOICE-13 | `tests/server/choice-effects.test.ts` | CHOICE-13 A005 場上沒有可發動的結算效果時直接結束，不留待處理 | 已驗 |
| 精靈發動場上所有結算效果 | CHOICE-14 | `tests/server/choice-effects.test.ts` | CHOICE-14 D008 複製場上的 A005 時同樣發動 W008 的結算效果 | 已驗 |
| 牌面文字對齊 Wiki 牌表 | TEXT-1 | `src/data/cards/__tests__/wiki-card-text.test.ts` | 基本牌 70 張的中文牌面文字與 Wiki 卡表一致 | 已驗 |
| 牌面文字對齊 Wiki 牌表 | TEXT-2 | `src/data/cards/__tests__/wiki-dlc-cards.test.ts` | 擴充 28 張牌的屬性、費用與中文牌面文字與 Wiki 卡表一致；擴充牌的屬性分組清單與卡片屬性一致 | 已驗 |
| 選擇效果 | 逐張驗證 | `src/lib/__tests__/choice-effects.test.ts` | 各張牌的可選目標、條件不成立、選擇不合法 | 已驗 |
| 複製效果 | A008、D008 | `src/lib/__tests__/choice-effects.test.ts` | 複製類效果：可選目標、複製收回效果收回自己、被複製的效果再選一次、無可複製時照常召喚、只允許一層複製 | 已驗 |

規則來源（行號為規則書純文字檔的行）：

- 基本版規則書（法文）：召喚時執行即時效果（fr:255、fr:290）；即時效果無法完整執行時不能召喚，例如沒有水屬性牌可棄就不能召喚 Molosse de Braise（fr:365–367）；條件不成立時效果不發動，例如不能棄牌就不獲得（fr:377–378）；牌的效果優先於規則（fr:380）。
- 擴充版規則書（英文）：即時效果任何一部分無法執行就不能召喚（art:52，Pyro 範例 art:53–55）；固定費用不受降費影響，貝爾芬格在場時火屬性牌一律付 1，赫斯提亞也付 1，飛馬不再降（art:56–58）；龍蛋、曼德拉草的效果會棄掉自己（art:66–67）。
- [Vale of Eternity Wiki：Dragon Egg](https://valeofeternity.wiki.gg/wiki/Dragon_Egg)：手牌沒有其他龍卡就不能召喚龍蛋；龍蛋召喚後立刻棄掉，不占場地；把龍卡的費用降為 3。[BGG 討論串](https://boardgamegeek.com/thread/3263599/aeris-recover-question-solved)也把手牌沒有可召喚龍卡時的龍蛋列為不能召喚。

- [Vale of Eternity Wiki：Artifacts Expansion](https://valeofeternity.wiki.gg/wiki/Artifacts_Expansion)：擴充 28 張牌的韓文牌表（屬性、費用、效果文字）；英文牌名依圖庫順序對應。
- [Vale of Eternity Wiki：Korean Cards](https://valeofeternity.wiki.gg/wiki/Korean_Cards)：70 張基本牌的費用與效果文字。依此修正 F002、F003 為 0 費，E004 為 6 費，A001、A015、W009、D001 為 3 費；D003～D006 棄牌對象依序為水、火、風、土；D010 為每個家族 4 分。

需要玩家選擇的牌（`src/lib/choice-effects.ts`）：

| 牌 | 時機 | 選擇與結果 |
|---|---|---|
| W010 | 召喚 | 4 選 2 不同選項：1 顆 6 點石、抽 1 張、2 顆 3 點石、4 分 |
| E005 | 召喚 | 棄 1 張手牌，得到其費用的分數；沒有手牌不能召喚 |
| E011 | 召喚 | 棄掉自己以外的 0～3 張場上牌 |
| D007 | 召喚 | 收回自己以外的 1 張場上牌，得到其費用的分數；沒有其他場上牌不能召喚 |
| F013 | 結算 | 收回 1 張費用 2 以下、有即時效果的場上牌 |
| F014 | 結算 | 收回 1 張有即時效果的火屬性場上牌 |
| W007 | 結算 | 交出 1 顆 3 點石換 1 顆 6 點石，或交出 1 顆 6 點石換 3 顆 3 點石 |
| E003 | 結算 | 指定 1 位對手，奪 1 分 |
| E007 | 結算 | 失去 0／1／2 分，換 1 顆 1／3／6 點石 |
| E010 | 結算 | 棄 1 張手牌，得 1 顆 6 點石 |
| E012 | 結算 | 從棄牌堆拿回 1 張土屬性牌 |
| A008 | 結算 | 複製自己以外、可發動的 1 張場上牌的結算效果；複製收回效果時收回 A008 自己；被複製的效果需要選擇時再選一次 |
| W011、D003～D006 | 召喚 | 指定 1 位場上有龍／水／火／風／土屬性牌的玩家（可指定自己）；只有 1 張時直接棄掉，2 張以上由該玩家選，60 秒未選自動棄第一張；都沒有時不能召喚 |
| A005 | 召喚 | 場上其他可發動的結算效果列為待處理，依玩家選的順序逐張發動，處理完前不能結束回合 |
| D008 | 召喚 | 複製自己以外 1 張場上牌的即時效果；被複製的效果需要選擇時再選一次；場上只有免費召喚、棄牌類等無法複製的即時效果時照常召喚但沒有效果；場上沒有即時效果牌時不能召喚 |

多人模式自動計分的牌（`src/lib/card-scoring.ts`）：

| 類型 | 牌 |
|---|---|
| 召喚即時效果 | F002 F003 F004 F007 F008 F010 F015、W001 W004 W009 W011 W013 W015、E004 E013 E014 E015 E016、A002 A003 A004 A006 A007 A013 A014 A015、D002～D006 D009 D010（W011、D003～D006 的分數，棄牌部分見上表） |
| 結算效果 | F005 F006 F009、W003 W005 W008 W014、E008 E009、A001 A009 A010 A011 A012 |
| 召喚其他牌時觸發 | F011 W002 W012 E006 A007 |
| 每張牌每個時機都有處理方式 | MATRIX-1 | `src/lib/__tests__/rule-matrix.test.ts` | L3 規則矩陣：70 張牌每個時機都有處理方式（7 項） | 已驗 |
| 每張牌每個時機都有處理方式 | 不變量 | `src/lib/__tests__/rule-matrix.test.ts` | L1 不變量：任意狀態下的結算結果（5 項） | 已驗 |
| 牌庫時機欄位對齊牌面 | TIMING-1、TIMING-2 | `src/data/cards/__tests__/effect-timing.test.ts` | 結算效果與收回牌的時機欄位 | 已驗 |

限制：

- W011、D003～D006：沒有斷線偵測，被指定的玩家斷線時等到 60 秒逾時才自動棄第一張；逾時由 Durable Object alarm 觸發（`worker/game-room.ts`）。同一個動作內又有第二個獵人要等待時，第二個直接棄第一張。
- 依牌面文字自行解讀的部分：E007 失去分數不足時不能選該選項；E003 指定 0 分的對手時奪 0 分；A008、D008 不能複製自己或另一張 A008／D008，D008 不能複製免費召喚（E001、D001）與棄牌類（W011、D003～D006）的即時效果；被複製的效果只再選一層。
- 直接寫入模式（預設）下，選擇的驗證在玩家端交易內執行；伺服器權威模式才由伺服器驗證。
- 即時效果以免費召喚全部完成後的場上計算。
- 降低石頭價值的效果不套用在付款上。
- 擴充 28 張牌只對齊了屬性、費用與牌面文字，不在牌庫裡，效果沒有實作，也不在自動計分範圍；`baseScore` 欄位 Wiki 沒有對應資料，維持原值。擴充版神器不在自動計分範圍。
- 拿石頭、收回場上牌、拿棄牌堆的牌、切換區域加成仍是開放給玩家的手動功能。
- 牌面依據為 Wiki 牌表，未對照實體牌。
