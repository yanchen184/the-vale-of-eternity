# lobby-account

## Purpose

永恆山谷只從遊戲王大廳登入：大廳帳號是唯一入口，名稱取大廳暱稱。資料庫身分仍是 Firebase 匿名登入，大廳帳號與匿名 uid 之間沒有伺服器端綁定。名稱以「缺口」開頭的需求是已知限制，不是目標。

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

已登入大廳時，首頁與建房、加入畫面的名稱欄 SHALL 填入大廳暱稱且唯讀；單人模式 `/play` 的名稱欄同樣唯讀並取大廳暱稱。

#### Scenario: 建房

- **WHEN** 大廳暱稱為「甲」的玩家建房
- **THEN** 名稱欄為「甲」，房間內玩家名稱為「甲」

### Requirement: 首頁大廳面板

首頁 SHALL 顯示大廳帳號面板，狀態為 `checking`、`signed-in`、`signed-out` 或 `unreachable`。已登入時顯示暱稱與登出；連不到大廳時顯示原因與重試。

#### Scenario: 登出

- **WHEN** 已登入的玩家按登出
- **THEN** 大廳 session 清除、Firebase 登出，重新整理後面板仍是 `signed-out`，入口停用

### Requirement: 資料庫身分

遊戲 SHALL 以 Firebase 匿名登入取得資料庫身分；資料庫規則（`database.rules.json`）以匿名 uid 判斷房間成員與輪次，與未接大廳前相同，沒有放寬。

#### Scenario: 進房

- **WHEN** 已登入大廳的玩家建房或加入
- **THEN** 以匿名 uid 寫入房間，名稱寫入後不能修改

### Requirement: 缺口：暱稱不在伺服器端驗證

資料庫 SHALL 不驗證玩家名稱是否等於大廳暱稱：繞過畫面直接以 REST 寫資料庫的匿名用戶可自取名稱。同一大廳帳號在不同瀏覽器是不同 uid。要在伺服器端綁定需部署 `lobbyLogin`（Cloud Functions，需 Blaze），或用 Identity Platform OIDC（需計費）。

#### Scenario: 以 REST 建房

- **WHEN** 匿名用戶不經畫面，以 REST 建房並自填名稱
- **THEN** 寫入成功，名稱不受大廳約束

### Requirement: 票證換身分（未啟用）

`functions/src/lobby.ts` 的 `lobbyLogin` SHALL 只接受大廳簽發、`aud` 含 `vale`、未過期、簽發者為 `LOBBY_ORIGIN` 的 ES256 票證，回傳 uid 為 `lobby-<大廳帳號 id>`、claims 含 `lobby: true` 與 `lobbyName` 的自訂 token；`kid` 不在快取時重取 JWKS（60 秒內不重取，快取 10 分鐘）。前端目前不呼叫它，正式環境也未部署。

#### Scenario: 錯票

- **WHEN** 票證缺少、不是 JWT、簽章被竄改、`aud` 是別款遊戲、`kid` 不在大廳公鑰中或已過期
- **THEN** 回傳 `unauthenticated`

## Evidence and limits

| 需求 | 條件 | 測試檔 | 測試名稱 | 狀態 |
|---|---|---|---|---|
| 入口只認大廳登入 | — | `tests/emulator/lobby-gate.ui.ts` | GATE-1 | 通過 |
| 名稱取大廳暱稱 | — | `tests/emulator/current-state.ui.ts` | UI-1、UI-3、UI-4 | 通過 |
| 首頁大廳面板 | 登入與登出 | `tests/emulator/lobby-gate.ui.ts` | GATE-2 | 通過 |
| 資料庫身分 | 規則模式 | `tests/emulator/*.test.ts` | 規則模式全部測試 | 通過 |
| 缺口：暱稱不在伺服器端驗證 | — | — | — | 無自動測試，依據為 `database.rules.json` 只對帶 `lobby` claim 的身分比對暱稱 |
| 票證換身分（未啟用） | 有效票證 | `tests/emulator/server/lobby.test.ts` | LOBBY-S1、LOBBY-S2 | 通過 |
| 票證換身分（未啟用） | 錯票、換鑰 | `functions/src/lobby.test.ts` | lobbyLogin、verifyTicket、jwksFetcher | 通過 |

- 畫面測試以 `tests/lobby/fakeLobby.mjs` 當大廳，SDK 為 `tests/lobby/public/sdk/yc-game-auth.js`（複製自 game-lobby），在 CI 的 emulator job 執行。
- 正式環境驗收見 `docs/lobby-sso.md`。
