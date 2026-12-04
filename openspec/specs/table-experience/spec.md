# table-experience

## Purpose

玩家從畫面操作的流程。程式基準為 `5cb4b96`。本檔描述目前行為；名稱以「缺口」開頭的需求是已知錯誤，不是目標，修正時應改寫。

## Requirements

### Requirement: 單人入口

首頁「單人遊戲」SHALL 讓玩家進入一人房間的選牌階段。

#### Scenario: 開始單人局（UI-1）

- **WHEN** 玩家輸入名字並開始
- **THEN** 看到 2 張可選的牌

### Requirement: 兩人第一回合

大廳 SHALL 讓兩位玩家建房、加入並打完第一回合。

#### Scenario: 2560×1440 完整回合（UI-2）

- **WHEN** 兩人選牌、賣牌、召喚並完成結算
- **THEN** 進入第 2 回合

### Requirement: 缺口：首頁創建遊戲進不了房間

首頁「創建遊戲」目前 SHALL 在建房後回到首頁。

#### Scenario: 從首頁建房（UI-3）

- **WHEN** 玩家輸入名字並創建
- **THEN** 顯示房間已創建，但停在首頁

### Requirement: 缺口：空場地顯示程式錯誤

有玩家場上沒牌時，最後一人結束回合後畫面目前 SHALL 顯示程式錯誤。

#### Scenario: 單人不召喚就結束（UI-4）

- **WHEN** 玩家結束回合
- **THEN** 看到 `player.field is not iterable`

### Requirement: 缺口：完成結算按鈕被遮住

在 1440×900 與 1920×1080，手牌面板目前 SHALL 蓋住「完成結算」。

#### Scenario: 常見桌機尺寸（UI-5）

- **WHEN** 玩家以標準或縮小面板點「完成結算」
- **THEN** 點不到；改按「回合結束」可進入下一回合

## Evidence and limits

| 需求 | 條件 | 測試檔 | 測試名稱 | 狀態 |
|---|---|---|---|---|
| 單人入口 | UI-1 | `tests/emulator/current-state.ui.ts` | UI-1 單人：從首頁進入，建立一人房間並進入選牌 | 已驗 |
| 兩人第一回合 | UI-2 | `tests/emulator/current-state.ui.ts` | UI-2 兩人：建房、選牌、賣牌、召喚、結算，進入第 2 回合（視窗 2560×1440） | 已驗 |
| 缺口：首頁創建遊戲進不了房間 | UI-3 | `tests/emulator/current-state.ui.ts` | UI-3 缺口：首頁「創建遊戲」建房後回到首頁，進不了房間 | 已驗 |
| 缺口：空場地顯示程式錯誤 | UI-4 | `tests/emulator/current-state.ui.ts` | UI-4 缺口：有玩家場上沒牌時，最後一人結束回合會看到程式錯誤 | 已驗 |
| 缺口：完成結算按鈕被遮住 | UI-5 | `tests/emulator/current-state.ui.ts` | UI-5 缺口：1440×900 與 1920×1080 點不到「完成結算」，只能按頂端「回合結束」 | 已驗 |

- 手機尺寸、斷線重連、3 人與 4 人的畫面流程未測。
- UI-2 與 UI-5 的捕捉牌由測試指定，以便固定賣牌與召喚的內容。
