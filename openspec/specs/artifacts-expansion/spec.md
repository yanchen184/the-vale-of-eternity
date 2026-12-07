# artifacts-expansion

## Purpose

神器擴充模式。程式基準為 `5cb4b96`。本檔描述目前行為；名稱以「缺口」開頭的需求是已知錯誤，不是目標，修正時應改寫。

## Requirements

### Requirement: 依序選神器

擴充模式 SHALL 從先手起依序選擇並確認神器。

#### Scenario: 兩人選擇（ART-1）

- **WHEN** 第二位搶先選，再改依順序選擇
- **THEN** 搶先被拒絕，全員確認後標為完成

### Requirement: 不可連續選同一個

系統 SHALL 拒絕玩家選擇自己上一回合用過的神器。

#### Scenario: 第 2 回合重選（ART-2）

- **WHEN** 玩家選上一回合的神器
- **THEN** 操作被拒絕

### Requirement: 缺口：沒有擴充牌

擴充模式目前 SHALL 只使用 70 張基本牌；原版加入 28 張新牌，建房畫面也寫有 28 張。

#### Scenario: 開始擴充局（ROOM-6）

- **WHEN** 房主開始 3 人擴充局
- **THEN** 牌庫加市場共 70 張

### Requirement: 缺口：可在選神器前選牌

服務目前 SHALL 不檢查神器是否選完就接受選牌。

#### Scenario: 先選牌（ART-3）

- **WHEN** 先手在選神器前選牌並確認
- **THEN** 選牌成功，神器選擇未完成

### Requirement: 缺口：賢者之石卡住選擇

庇護所沒有牌時，選擇賢者之石目前 SHALL 使神器選擇停在該玩家。

#### Scenario: 庇護所為空（ART-4）

- **WHEN** 先手確認賢者之石並執行
- **THEN** 執行被拒絕，仍輪到先手

## Evidence and limits

| 需求 | 條件 | 測試檔 | 測試名稱 | 狀態 |
|---|---|---|---|---|
| 依序選神器 | ART-1 | `tests/emulator/current-state.test.ts` | ART-1 依先手順序選擇，全員確認後才標為完成 | 已驗 |
| 不可連續選同一個 | ART-2 | `tests/emulator/current-state.test.ts` | ART-2 不可連續兩回合選同一個神器 | 已驗 |
| 缺口：沒有擴充牌 | ROOM-6 | `tests/emulator/current-state.test.ts` | ROOM-6 缺口：擴充模式仍是 70 張基本牌 | 已驗 |
| 缺口：可在選神器前選牌 | ART-3 | `tests/emulator/current-state.test.ts` | ART-3 缺口：服務允許在選神器前先選牌 | 已驗 |
| 缺口：賢者之石卡住選擇 | ART-4 | `tests/emulator/current-state.test.ts` | ART-4 缺口：庇護所沒有牌時選賢者之石，選擇流程無法往下 | 已驗 |

- 行動型神器只有 `incense_burner`、`monkey_king_staff`、`book_of_thoth` 有處理程式；由讀碼得出，效果未測。
- 80 分結束門檻由 ROUND-2b 驗證；擴充模式從畫面打完一局由 `table-experience` 的 EXP-1 驗證（固定打法，未涵蓋各神器效果）；額外區域未測。
