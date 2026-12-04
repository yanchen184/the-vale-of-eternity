# scoring-and-end

## Purpose

最終計分與遊戲結束。程式基準為 `5cb4b96`。本檔描述目前行為；名稱以「缺口」開頭的需求是已知錯誤，不是目標，修正時應改寫。

## Requirements

### Requirement: 缺口：沒有自動結束

系統目前 SHALL 不因分數達 60 或第 10 回合結束而結束遊戲；原版兩者皆會結束。

#### Scenario: 第 10 回合且 99 分（ROUND-2）

- **WHEN** 全員完成結算
- **THEN** 進入第 11 回合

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

### Requirement: 缺口：沒有結束入口

多人遊戲頁目前 SHALL 不呼叫 `endGame`，因此玩家無法從畫面進入結算視窗。

#### Scenario: 尋找結束操作

- **WHEN** 玩家在多人遊戲頁進行遊戲
- **THEN** 沒有操作會把狀態改為已結束

## Evidence and limits

| 需求 | 條件 | 測試檔 | 測試名稱 | 狀態 |
|---|---|---|---|---|
| 缺口：沒有自動結束 | ROUND-2 | `tests/emulator/current-state.test.ts` | ROUND-2 缺口：第 10 回合且超過 60 分仍會進第 11 回合 | 已驗 |
| 缺口：最終分數覆蓋計分軌 | SCORE-1 | `tests/emulator/current-state.test.ts` | SCORE-1 缺口：最終分數不含計分軌分數，並覆蓋它 | 已驗 |
| 缺口：空場地無法計分 | SCORE-2 | `tests/emulator/current-state.test.ts` | SCORE-2 缺口：有人場上沒牌時，最終計分失敗 | 已驗 |
| 缺口：沒有結束入口 | — | — | — | 無自動測試，依據見下 |

- 沒有結束入口由全文搜尋 `endGame` 的呼叫處得出。
- 同分時的名次判定未測。
