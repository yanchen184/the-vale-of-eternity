# rooms-and-setup

## Purpose

房間建立、加入、開局、身分與資料連線。本檔描述目前行為；名稱以「缺口」開頭的需求是已知錯誤，不是目標，修正時應改寫。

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

多人模式 SHALL 以對局伺服器驗票得到的大廳帳號 id 當作 playerId（見 `lobby-account` 規格）。用戶端不能直接寫入資料，只能送 `worker/game-server.ts` 白名單內的服務方法；伺服器在執行前檢查：參數中的 playerId 等於連線身分；對既有房間的動作只接受房間成員（加入房間除外）；房號參數符合格式。輪次、階段、費用等遊戲規則由服務方法檢查。讀取只允許房間成員讀自己的房間，房號索引與根節點誰都不能讀，路徑與查詢格式受限。

#### Scenario: 房間成員讀取（SRV-1）

- **WHEN** 房間成員讀取自己的房間
- **THEN** 讀得到

#### Scenario: 外人讀取（SRV-2）

- **WHEN** 不在房間內的人讀取房間，或任何人讀取房號索引、根節點，或以 `..` 等格式錯誤的路徑讀取
- **THEN** 被拒絕

#### Scenario: 冒用身分（SRV-4）

- **WHEN** 玩家以另一位玩家的 playerId 結束回合或建房
- **THEN** 被拒絕，狀態不變

#### Scenario: 外人送動作（SRV-5）

- **WHEN** 不在房間內的人對房間送出動作
- **THEN** 被拒絕

#### Scenario: 白名單以外的方法（SRV-6）

- **WHEN** 送出白名單以外的方法、非陣列參數或格式錯誤的房號
- **THEN** 被拒絕

#### Scenario: 違反遊戲規則（SRV-7）

- **WHEN** 結算階段召喚，或不是自己的回合時結束回合
- **THEN** 被拒絕並回傳服務的錯誤訊息

#### Scenario: 房號不重複（SRV-13）

- **WHEN** 建房時隨機產生的房號已被使用
- **THEN** 改用其他房號

#### Scenario: 兩人同時加入最後一個空位（SRV-11）

- **WHEN** 兩人同時加入最後一個空位
- **THEN** 只有一人加入

### Requirement: 資料連線

前端 SHALL 只經 WebSocket `/api/ws` 讀取房間與送出動作，單人模式也一樣；所有資料存在對局伺服器的 Durable Object。動作完成後，伺服器 SHALL 先推送訂閱的新值，再回覆該動作的 `result`（`worker/game-room.ts:100-101`）。連線斷開、被換掉或在登入完成前被關閉時，進行中的連線與請求 SHALL 以「連線中斷」失敗（`src/lib/db-remote.ts:41`）。

#### Scenario: 單人開局

- **WHEN** 已登入大廳的玩家從首頁進入單人遊戲
- **THEN** 透過對局伺服器建立一人房間並進入選牌

#### Scenario: 新值先於結果（DISCARD-1）

- **WHEN** 玩家超過石頭上限時丟回一顆石頭
- **THEN** 新的石頭數先於該動作的 `result` 到達畫面

#### Scenario: 斷線時進行中的請求失敗

- **WHEN** 動作送出後連線斷開，或連線在登入完成前被關閉
- **THEN** 該動作或連線以「連線中斷」失敗，不會永遠等待；仍有訂閱時重連並重新訂閱

## Evidence and limits

| 需求 | 條件 | 測試檔 | 測試名稱 | 狀態 |
|---|---|---|---|---|
| 房間人數與加入 | ROOM-2 | `tests/server/current-state.test.ts` | ROOM-2 滿房與已開始的房間拒絕加入 | 已驗 |
| 只有房主能開始 | ROOM-3 | `tests/server/current-state.test.ts` | ROOM-3 只有房主能開始 | 已驗 |
| 開局配置 | ROOM-1 | `tests/server/current-state.test.ts` | ROOM-1 %i 人開局：市場為人數×2、起始分數依座位 1 起跳 | 已驗 |
| 單人房 | ROOM-4 | `tests/server/current-state.test.ts` | ROOM-4 單人房一個人就能開始，沒有電腦對手 | 已驗 |
| 缺口：市場固定出現 F007 | ROOM-5 | `tests/server/current-state.test.ts` | ROOM-5 缺口：第一回合市場一定有伊夫利特 F007 | 已驗 |
| 身分與授權 | SRV-1 | `tests/server/server-actions.test.ts` | SRV-1 房間成員讀得到自己的房間 | 已驗 |
| 身分與授權 | SRV-2 | `tests/server/server-actions.test.ts` | SRV-2 外人讀不到房間；房號索引與根節點誰都讀不到；路徑格式錯誤被拒 | 已驗 |
| 身分與授權 | SRV-4 | `tests/server/server-actions.test.ts` | SRV-4 以別人的 playerId 行動被拒，狀態不變 | 已驗 |
| 身分與授權 | SRV-5 | `tests/server/server-actions.test.ts` | SRV-5 外人不能對房間送動作 | 已驗 |
| 身分與授權 | SRV-6 | `tests/server/server-actions.test.ts` | SRV-6 白名單以外的方法與格式錯誤的參數被拒 | 已驗 |
| 身分與授權 | SRV-7 | `tests/server/server-actions.test.ts` | SRV-7 非法行動回傳服務的錯誤訊息：結算階段不能召喚、不是自己的回合不能結束 | 已驗 |
| 身分與授權 | SRV-13 | `tests/server/server-actions.test.ts` | SRV-13 建房時房號不與既有房間重複 | 已驗 |
| 身分與授權 | SRV-11 | `tests/server/server-actions.test.ts` | SRV-11 兩人同時搶最後一個座位：只有一人加入 | 已驗 |
| 資料連線 | UI-1 | `tests/server/current-state.ui.ts` | UI-1 單人：從首頁進入，建立一人房間並進入選牌 | 已驗 |
| 資料連線 | DISCARD-1 | `tests/server/table.ui.ts` | DISCARD-1 丟石：伺服器先推送新的石頭數再回覆結果，按鈕解鎖時畫面已是新的石頭數 | 已驗 |
| 資料連線 | — | `src/lib/__tests__/db-remote.test.ts` | 送出後斷線：進行中的動作以連線中斷失敗 | 已驗 |
| 資料連線 | — | `src/lib/__tests__/db-remote.test.ts` | 登入完成前關閉連線：等待中的連線以連線中斷失敗 | 已驗 |
| 資料連線 | — | `src/lib/__tests__/db-remote.test.ts` | 取票證期間連線被關閉：放棄這次連線、不開 socket | 已驗 |
| 資料連線 | — | `src/lib/__tests__/db-remote.test.ts` | 斷線後重連並重新訂閱，之後的動作正常完成 | 已驗 |

- 對局伺服器測試（`tests/server/*.test.ts`）在同一個行程以 `MemoryBackend` 執行 `GameServer`，不經 WebSocket；WebSocket、驗票與 Durable Object 由畫面測試（`wrangler dev`）涵蓋。
- 所有動作在 `GameServer` 依序執行，一次一個。
