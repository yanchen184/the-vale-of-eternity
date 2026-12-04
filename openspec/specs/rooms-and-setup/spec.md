# rooms-and-setup

## Purpose

房間建立、加入、開局與資料連線。程式基準為 `5cb4b96`。本檔描述目前行為；名稱以「缺口」開頭的需求是已知錯誤，不是目標，修正時應改寫。

## Requirements

### Requirement: 房間人數與加入

多人服務 SHALL 以 6 位數房號建立 2–4 人房間，並拒絕加入已滿或已開始的房間。

#### Scenario: 拒絕加入（ROOM-2）

- **WHEN** 玩家加入已滿或已開始的房間
- **THEN** 加入失敗

### Requirement: 只有房主能開始

多人服務 SHALL 拒絕非房主開始遊戲。

#### Scenario: 訪客開始（ROOM-3）

- **WHEN** 非房主呼叫開始
- **THEN** 開始失敗

### Requirement: 開局配置

開始遊戲時，系統 SHALL 翻出人數×2 張市場牌，並依座位給 1、2、3、4 起始分。

#### Scenario: 2 至 4 人開局（ROOM-1）

- **WHEN** 房主開始 2、3 或 4 人局
- **THEN** 市場為人數×2 張，牌庫為 70 減市場張數，起始分依座位從 1 遞增

### Requirement: 單人房

單人模式 SHALL 使用同一套多人服務，並只有一位玩家。

#### Scenario: 一人開始（ROOM-4）

- **WHEN** 單人房開始
- **THEN** 進入選牌，玩家名單只有自己，沒有電腦對手

### Requirement: 缺口：市場固定出現 F007

系統目前 SHALL 在第一回合市場放入 F007；原版是隨機翻牌。

#### Scenario: 重複開局（ROOM-5）

- **WHEN** 連續開 5 局兩人遊戲
- **THEN** 每局市場都有 F007

### Requirement: 資料連線

正式前端 SHALL 直接連線正式 Realtime Database，包含單人模式與本機開發。

#### Scenario: 本機開發

- **WHEN** 以 `npm run dev` 開啟遊戲並建立房間
- **THEN** 房間寫入正式資料庫

## Evidence and limits

| 需求 | 條件 | 測試檔 | 測試名稱 | 狀態 |
|---|---|---|---|---|
| 房間人數與加入 | ROOM-2 | `tests/emulator/current-state.test.ts` | ROOM-2 滿房與已開始的房間拒絕加入 | 已驗 |
| 只有房主能開始 | ROOM-3 | `tests/emulator/current-state.test.ts` | ROOM-3 只有房主能開始 | 已驗 |
| 開局配置 | ROOM-1 | `tests/emulator/current-state.test.ts` | ROOM-1 %i 人開局：市場為人數×2、起始分數依座位 1 起跳 | 已驗 |
| 單人房 | ROOM-4 | `tests/emulator/current-state.test.ts` | ROOM-4 單人房一個人就能開始，沒有電腦對手 | 已驗 |
| 缺口：市場固定出現 F007 | ROOM-5 | `tests/emulator/current-state.test.ts` | ROOM-5 缺口：第一回合市場一定有伊夫利特 F007 | 已驗 |
| 資料連線 | — | — | — | 無自動測試，依據見下 |

- `src/lib/firebase.ts` 的連線目標由讀碼確認；未實際寫入正式資料庫。
- repo 沒有資料庫規則檔，正式環境的讀寫權限未確認。
