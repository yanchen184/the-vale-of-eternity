# scoring-and-end

## Purpose

最終計分與遊戲結束。程式基準為 `5cb4b96`。本檔描述目前行為；名稱以「缺口」開頭的需求是已知錯誤，不是目標，修正時應改寫。

## Requirements

### Requirement: 自動結束

全員完成結算時，若已是第 10 回合，或任一玩家分數達 60（擴充模式 80），系統 SHALL 把狀態設為已結束並記錄結束時間，不再進下一回合。「回合結束」與「完成結算」兩條路徑 SHALL 結果相同。

#### Scenario: 第 10 回合（ROUND-2）

- **WHEN** 第 10 回合全員完成結算，最高 5 分
- **THEN** 狀態為已結束，回合仍為 10

#### Scenario: 60 分（ROUND-2）

- **WHEN** 第 4 回合全員完成結算，有人 60 分
- **THEN** 狀態為已結束

#### Scenario: 未達條件（ROUND-2）

- **WHEN** 第 9 回合全員完成結算，最高 59 分
- **THEN** 進入第 10 回合選牌

#### Scenario: 擴充模式（ROUND-2b）

- **WHEN** 擴充模式最高 79 分與 80 分
- **THEN** 79 分繼續，80 分結束

### Requirement: 缺口：最終分數覆蓋計分軌

最終計分目前 SHALL 只計場上牌、計分效果與石頭，並覆蓋遊戲中累積的分數。

#### Scenario: 已有累積分數（SCORE-1）

- **WHEN** 執行最終計分
- **THEN** 結果不含累積分數，原分數被覆蓋

### Requirement: 缺口：空場地無法計分

任一玩家場上沒牌時，最終計分目前 SHALL 失敗。

#### Scenario: 場上沒牌（SCORE-2）

- **WHEN** 執行最終計分
- **THEN** 呼叫端收到錯誤

### Requirement: 結束後進入最終計分

多人遊戲頁在狀態變為已結束時 SHALL 呼叫最終計分，因此會套用上面兩項計分缺口。

#### Scenario: 遊戲自動結束

- **WHEN** 狀態變為已結束
- **THEN** 頁面呼叫 `calculateFinalScores`

## Evidence and limits

| 需求 | 條件 | 測試檔 | 測試名稱 | 狀態 |
|---|---|---|---|---|
| 自動結束 | ROUND-2 | `tests/emulator/current-state.test.ts` | ROUND-2 %s：第 %i 回合、最高 %i 分 → %s | 已驗 |
| 自動結束 | ROUND-2b | `tests/emulator/current-state.test.ts` | ROUND-2b 擴充模式 80 分才結束 | 已驗 |
| 自動結束 | FULL-1 | `tests/emulator/full-game.test.ts` | FULL-1 打滿 10 回合後結束，牌數守恆，召喚有扣石頭 | 已驗 |
| 自動結束 | — | `src/services/__tests__/round-transition.test.ts` | shouldEndGame | 已驗 |
| 缺口：最終分數覆蓋計分軌 | SCORE-1 | `tests/emulator/current-state.test.ts` | SCORE-1 缺口：最終分數不含計分軌分數，並覆蓋它 | 已驗 |
| 缺口：空場地無法計分 | SCORE-2 | `tests/emulator/current-state.test.ts` | SCORE-2 缺口：有人場上沒牌時，最終計分失敗 | 已驗 |
| 結束後進入最終計分 | — | — | — | 無自動測試，依據見下 |

- 結束後呼叫最終計分由閱讀 `src/pages/MultiplayerGame.tsx` 得出；畫面上的結算視窗未測。
- 同分時的名次判定未測。
