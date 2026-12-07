# lobby-account

## Purpose

永恆山谷只從遊戲王大廳登入：大廳帳號是唯一入口，也是對局伺服器上的玩家身分，名稱取大廳暱稱。對局伺服器（`worker/game-room.ts`）直接驗大廳簽發的票證，不經其他登入服務。

## Requirements

### Requirement: 入口只認大廳登入

首頁 SHALL 先向大廳 SDK 查詢登入狀態。未登入大廳、或連不到大廳時，單人遊戲、線上多人、創建遊戲、加入遊戲四個入口停用；`/multiplayer`、`/multiplayer/:gameId`、`/play`、`/game`、`/gameboard` 導回首頁。

#### Scenario: 未登入直接開遊戲路徑

- **WHEN** 未登入大廳的瀏覽器開啟 `/multiplayer` 或任一遊戲路徑
- **THEN** 導回首頁，大廳面板狀態為 `signed-out`

#### Scenario: 登入

- **WHEN** 未登入的玩家按「登入遊戲王大廳」
- **THEN** 轉到大廳 `login.html?return=<目前網址>`

### Requirement: 名稱取大廳暱稱

已登入大廳時，首頁與建房、加入畫面的名稱欄 SHALL 填入大廳暱稱且唯讀；單人模式 `/play` 的名稱欄同樣唯讀並取大廳暱稱。對局伺服器寫入的玩家名稱一律取自驗票得到的大廳暱稱，用戶端傳入的名稱不採用。

#### Scenario: 建房

- **WHEN** 大廳暱稱為「甲」的玩家建房
- **THEN** 名稱欄為「甲」，房間內玩家名稱為「甲」

#### Scenario: 傳入別的名稱

- **WHEN** 用戶端建房或加入時傳入的名稱與大廳暱稱不同
- **THEN** 房間內玩家名稱仍是大廳暱稱

### Requirement: 首頁大廳面板

首頁 SHALL 顯示大廳帳號面板，狀態為 `checking`、`signed-in`、`signed-out` 或 `unreachable`。已登入時顯示暱稱與登出；連不到大廳時顯示原因與重試。

#### Scenario: 登出

- **WHEN** 已登入的玩家按登出
- **THEN** 大廳 session 清除、對局連線關閉，重新整理後面板仍是 `signed-out`，入口停用

### Requirement: 對局身分

瀏覽器 SHALL 經 WebSocket `/api/ws` 連上對局伺服器，第一則訊息為 `hello`，附上向大廳 SDK 取得的 `vale` 票證。伺服器驗票通過後回傳 `welcome`（含大廳帳號 id 與暱稱），之後該連線的動作、讀取與訂閱都以這個 id 為玩家身分；動作的 `playerId` 不等於這個 id 時被拒。未送 `hello` 前的其他訊息被拒並關閉連線。

#### Scenario: 進房

- **WHEN** 已登入大廳的玩家建房或加入
- **THEN** 房間內的 playerId 是大廳帳號 id

#### Scenario: 冒用別人的 playerId

- **WHEN** 玩家以另一位玩家的 playerId 送出動作
- **THEN** 被拒絕，狀態不變

### Requirement: 票證驗證

對局伺服器 SHALL 只接受符合下列條件的票證：ES256 簽章且 `kid` 在大廳 `/.well-known/jwks.json` 中、`iss` 等於 `LOBBY_ORIGIN`、`aud` 含 `vale`、`exp` 未過、`iat` 不在未來、`sub` 符合 `^[A-Za-z0-9-]{1,64}$`、`jti` 符合 `^[A-Za-z0-9_-]{1,128}$`，長度不超過 4096 字元。JWKS 快取 10 分鐘；`kid` 不在快取時重取，距上次取得不滿 1 分鐘時不重取。驗票失敗時回 `error` 並以 1008 關閉連線。

#### Scenario: 錯票

- **WHEN** 票證缺少、不是 JWT、`alg` 不是 ES256、簽章被竄改、`aud` 是別款遊戲、簽發者不是大廳、`kid` 不在大廳公鑰中或已過期
- **THEN** 驗票失敗，連線關閉

#### Scenario: 大廳換鑰

- **WHEN** 票證的 `kid` 是快取取得後大廳才新增的公鑰
- **THEN** 重取 JWKS 後驗票通過

### Requirement: 票證只能用一次

對局伺服器 SHALL 以 Durable Object 的 SQLite 表 `used_tickets` 記錄已用過的 `jti`，到期（`exp` 加 30 秒）後刪除。同一 `jti` 第二次出現時驗票失敗。

#### Scenario: 重放票證

- **WHEN** 已用來連線過的票證再次用於 `hello`
- **THEN** 回 `error`「票證已使用過」並關閉連線

#### Scenario: Durable Object 重建

- **WHEN** Durable Object 重新啟動後收到用過且未到期的票證
- **THEN** 仍被拒絕

## Evidence and limits

| 需求 | 條件 | 測試檔 | 測試名稱 | 狀態 |
|---|---|---|---|---|
| 入口只認大廳登入 | — | `tests/server/lobby-gate.ui.ts` | GATE-1 | 通過 |
| 名稱取大廳暱稱 | 畫面 | `tests/server/current-state.ui.ts` | UI-1、UI-3、UI-4 | 通過 |
| 名稱取大廳暱稱 | 伺服器 | `tests/server/server-actions.test.ts` | SRV-12 | 通過 |
| 首頁大廳面板 | 登入與登出 | `tests/server/lobby-gate.ui.ts` | GATE-2 | 通過 |
| 對局身分 | — | `tests/server/server-actions.test.ts` | SRV-4、SRV-5 | 通過 |
| 對局身分 | 完整對局 | `tests/server/lobby-full-game.test.ts` | LOBBY-FULL-1 | 通過 |
| 票證驗證 | — | `tests/server/lobby-ticket.test.ts` | verifyTicket、jwksFetcher、createLobbyVerifier | 通過 |
| 票證只能用一次 | — | `tests/server/ticket-ledger.test.ts` | TicketLedger | 通過 |

- 畫面測試以 `tests/lobby/fakeLobby.mjs` 當大廳，SDK 為 `tests/lobby/public/sdk/yc-game-auth.js`（複製自 game-lobby），對局伺服器為 `wrangler dev`（`tests/server/wrangler.ui.toml`），在 CI 的 server job 執行。
- `ticket-ledger.test.ts` 以 Node 內建 `node:sqlite` 代替 Durable Object 的 SQLite。
- 正式環境驗收見 `docs/lobby-sso.md`。
