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

### Requirement: 身分與授權

多人模式 SHALL 以 Firebase 匿名登入的 uid 當作 playerId，`database.rules.json` 依 uid 檢查：只有房間成員能讀取房間；行動與結算階段只有目前輪次的玩家能寫入共用狀態與別人的玩家資料；成員都能改自己玩家資料中 playerId、index 以外的欄位；hostId 不可改；座位只能在等待中依序新增自己的 uid。

#### Scenario: 未登入的連線讀寫房間或房號索引（AUTH-1）

- **WHEN** 未登入的連線讀寫房間或房號索引
- **THEN** 被拒絕

#### Scenario: 已登入但不在房間內的人讀取或寫入房間（AUTH-2）

- **WHEN** 已登入但不在房間內的人讀取或寫入房間
- **THEN** 被拒絕，房間狀態不變

#### Scenario: 外人呼叫結束回合或拿石頭（AUTH-3）

- **WHEN** 外人呼叫結束回合或拿石頭
- **THEN** 被拒絕，輪次不變

#### Scenario: 玩家以另一位玩家的 playerId 結束回合、拿石頭或召喚（AUTH-4）

- **WHEN** 玩家以另一位玩家的 playerId 結束回合、拿石頭或召喚
- **THEN** 被拒絕，被冒充者的資料與輪次不變

#### Scenario: 非目前輪次的玩家寫入共用狀態或別人的玩家資料（AUTH-5）

- **WHEN** 非目前輪次的玩家寫入共用狀態或別人的玩家資料
- **THEN** 被拒絕；改自己玩家資料的一般欄位可以，改 playerId 或 index 被拒絕

#### Scenario: 結算階段非輪到的玩家處理結算牌或改階段（AUTH-6）

- **WHEN** 結算階段非輪到的玩家處理結算牌或改階段
- **THEN** 被拒絕，待處理牌不變

#### Scenario: 成員改寫 hostId 或座位名單（AUTH-7）

- **WHEN** 成員改寫 hostId 或座位名單
- **THEN** 被拒絕

#### Scenario: 玩家以別人的 uid 建房，或改寫已存在的房號索引（AUTH-8）

- **WHEN** 玩家以別人的 uid 建房，或改寫已存在的房號索引
- **THEN** 被拒絕，房號仍指向原房間

#### Scenario: 玩家用別人的 uid、非下一個空位、滿房或已開局時加入（AUTH-9）

- **WHEN** 玩家用別人的 uid、非下一個空位、滿房或已開局時加入
- **THEN** 被拒絕

#### Scenario: 兩人同時加入最後一個空位（AUTH-10）

- **WHEN** 兩人同時加入最後一個空位
- **THEN** 只有一人成功，座位與玩家資料一致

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
| 身分與授權 | AUTH-1 | `tests/emulator/security.test.ts` | AUTH-1 未登入不能讀寫房間與房號索引 | 已驗 |
| 身分與授權 | AUTH-2 | `tests/emulator/security.test.ts` | AUTH-2 已登入的外人讀不到房間內容，也不能寫入任何欄位 | 已驗 |
| 身分與授權 | AUTH-3 | `tests/emulator/security.test.ts` | AUTH-3 外人呼叫服務方法時一律被拒絕 | 已驗 |
| 身分與授權 | AUTH-4 | `tests/emulator/security.test.ts` | AUTH-4 p1 以 p0 的 playerId 結束回合、召喚、拿石頭都被規則拒絕，狀態不變 | 已驗 |
| 身分與授權 | AUTH-5 | `tests/emulator/security.test.ts` | AUTH-5 非自己回合不能改共用狀態或別人的玩家資料；自己的玩家資料可以改 | 已驗 |
| 身分與授權 | AUTH-6 | `tests/emulator/security.test.ts` | AUTH-6 結算階段只有輪到的玩家能寫入共用狀態 | 已驗 |
| 身分與授權 | AUTH-7 | `tests/emulator/security.test.ts` | AUTH-7 房主欄位與座位不能被改寫 | 已驗 |
| 身分與授權 | AUTH-8 | `tests/emulator/security.test.ts` | AUTH-8 不能替別人建房，也不能搶用已存在的房號 | 已驗 |
| 身分與授權 | AUTH-9 | `tests/emulator/security.test.ts` | AUTH-9 加入只能用自己的 uid、只能坐下一個空位，滿房或已開局不能加入 | 已驗 |
| 身分與授權 | AUTH-10 | `tests/emulator/security.test.ts` | AUTH-10 兩人同時加入最後一個空位：只有一人成功，座位與玩家資料一致 | 已驗 |
| 資料連線 | — | — | — | 無自動測試，依據見下 |

- `src/lib/firebase.ts` 的連線目標由讀碼確認；未實際寫入正式資料庫。
- 規則檔為 `database.rules.json`，只在本機 emulator 驗過；正式環境需先在 Firebase 主控台啟用匿名登入，再手動部署規則，本分支沒有部署。
- 規則只檢查身分與輪次，不檢查遊戲邏輯：對局中成員可直接改自己玩家資料（含分數、石頭）；目前輪次的玩家，以及等待、選牌階段的任何成員，可直接寫入共用狀態。行動紀錄 `actionLog` 只能新增自己的紀錄（自己的 uid 與房內名稱），既有紀錄的欄位不能改、整份不能刪，但單筆刪除與截短擋不住；`actionLogs` 不能寫入；狀態為 `ENDED` 後成員不能再寫入房間（`tests/emulator/tamper.test.ts` TAMP-1 至 TAMP-6、KNOWN-1 至 KNOWN-5）。要完全防止需用伺服器權威模式（`database.rules.server.json` 與 `gameAction`，需 Blaze 付費方案，見 `openspec/changes/server-authoritative-actions`），尚未部署；伺服器模式下 KNOWN-1 至 KNOWN-5 對應的寫入都被拒（`tests/emulator/server/tamper.test.ts` TAMP-S1 至 TAMP-S3），兩種模式逐項對照見 `docs/lobby-sso.md`「規則模式與伺服器模式的安全差異」。
- 部署規則前建立、沒有 `roomCodes` 索引的舊房間，部署後無法以房號加入。
