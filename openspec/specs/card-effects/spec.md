# card-effects

## Purpose

70 張基本牌的自動效果。程式基準為 `5cb4b96`。本檔描述目前行為；名稱以「缺口」開頭的需求是已知錯誤，不是目標，修正時應改寫。

## Requirements

### Requirement: 自動效果範圍

系統 SHALL 只自動執行標為已實作的效果，其餘由玩家手動調整。

#### Scenario: 盤點基本牌（CARD-1）

- **WHEN** 檢查 70 張基本牌
- **THEN** 14 張有已實作的效果，56 張沒有

## Evidence and limits

| 需求 | 條件 | 測試檔 | 測試名稱 | 狀態 |
|---|---|---|---|---|
| 自動效果範圍 | CARD-1 | `tests/emulator/current-state.test.ts` | CARD-1 70 張牌中只有 14 張有標為已實作的效果 | 已驗 |

- 70 張牌的費用、分數與效果文字未逐張對照實體牌。
- 14 張已實作的效果未逐張驗證結果是否符合原版。
