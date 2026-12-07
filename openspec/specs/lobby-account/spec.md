# lobby-account

## Purpose

以遊戲王大廳帳號登入永恆山谷：大廳簽發的票證經 `lobbyLogin` 換成 Firebase 自訂 token，玩家以大廳暱稱建房、加入與對戰。本檔描述分支 `yanchen184/vale-lobby-sso` 的行為；名稱以「缺口」開頭的需求是已知限制，不是目標。

## Requirements

### Requirement: 票證換身分

`lobbyLogin` SHALL 只接受大廳簽發、`aud` 含 `vale`、未過期、簽發者為 `LOBBY_ORIGIN` 的 ES256 票證，並回傳 uid 為 `lobby-<大廳帳號 id>`、claims 含 `lobby: true` 與 `lobbyName` 的自訂 token。

#### Scenario: 有效票證

- **WHEN** 已登入大廳的玩家送出 `aud=vale` 的票證
- **THEN** 回傳 `lobby-<id>` 的自訂 token，同一大廳帳號每次登入都是同一個 uid

#### Scenario: 錯票

- **WHEN** 票證缺少、不是 JWT、簽章被竄改、`aud` 是別款遊戲、`kid` 不在大廳公鑰中或已過期
- **THEN** 回傳 `unauthenticated`，訊息分別為「缺少大廳票證」「票證格式錯誤」「票證簽章無效」「票證不是給這款遊戲的」「找不到對應的大廳公鑰」「票證已過期」

### Requirement: 大廳換鑰匙

票證的 `kid` 不在快取的公鑰中時，`lobbyLogin` SHALL 重取一次 `/.well-known/jwks.json`；距上次取得不到 60 秒時不重取。公鑰快取 10 分鐘。

#### Scenario: 新 kid

- **WHEN** 大廳換了簽章金鑰，票證帶新的 `kid`
- **THEN** 重取公鑰後驗證通過

### Requirement: 名稱固定為大廳暱稱

大廳帳號的玩家名稱 SHALL 等於 token 的 `lobbyName`；名稱寫入後任何帳號都不能修改。首頁與建房、加入畫面的名稱欄以大廳暱稱填入且唯讀。

#### Scenario: 改名

- **WHEN** 大廳帳號以 REST 改寫自己或別人在房間中的名稱
- **THEN** 資料庫規則拒絕

#### Scenario: 匿名玩家

- **WHEN** 未使用大廳帳號的匿名玩家建房或加入
- **THEN** 可自取名稱，原流程不變

### Requirement: 大廳帳號完整對局

兩個大廳帳號 SHALL 能從建房打到遊戲結束；行動紀錄每筆的 `playerId` 是大廳 uid、`playerName` 是該帳號的大廳暱稱。遊戲結束後，成員不能改分數、狀態、名稱或行動紀錄。

#### Scenario: 結束後竄改

- **WHEN** 遊戲結束後，大廳帳號改自己或對手的分數、把狀態改回等待、改名、改寫或刪除行動紀錄
- **THEN** 資料庫規則拒絕，結果不變

### Requirement: 首頁大廳面板

首頁 SHALL 顯示大廳帳號面板：未登入大廳時提供「登入遊戲王大廳」；已登入大廳時提供「以大廳帳號「暱稱」進入」；以大廳帳號進入後顯示暱稱與登出；換票失敗時以 alert 顯示原因且可重試。

#### Scenario: 登出

- **WHEN** 大廳玩家按登出
- **THEN** 大廳 session 清除、遊戲登出 Firebase，重新整理後面板仍是未登入

### Requirement: 缺口：尚未部署

正式環境 SHALL 尚未提供大廳登入：`lobbyLogin` 未部署，遊戲網站不在 `*.yanchen.app` 網域。

#### Scenario: 正式網站

- **WHEN** 開啟正式遊戲網站
- **THEN** 大廳面板無法換票

## Evidence and limits

| 需求 | 條件 | 測試檔 | 測試名稱 | 狀態 |
|---|---|---|---|---|
| 票證換身分 | 有效票證 | `tests/emulator/server/lobby.test.ts` | LOBBY-S1、LOBBY-S2 | 通過 |
| 票證換身分 | 錯票 | `tests/lobby/roundtrip.ui.ts` | LOBBY-UI | 通過（過期票證僅單元測試） |
| 票證換身分 | 錯票、過期 | `functions/src/lobby.test.ts` | lobbyLogin、verifyTicket | 通過 |
| 大廳換鑰匙 | — | `functions/src/lobby.test.ts` | 大廳換鑰匙、jwksFetcher | 通過 |
| 名稱固定為大廳暱稱 | 規則模式 | `tests/emulator/lobby-rules.test.ts` | LOBBY-R1 至 LOBBY-R4 | 通過 |
| 名稱固定為大廳暱稱 | 伺服器模式 | `tests/emulator/server/lobby.test.ts` | LOBBY-S4、LOBBY-S5 | 通過 |
| 大廳帳號完整對局 | 規則模式與伺服器模式 | `tests/emulator/lobby-full-game.test.ts` | LOBBY-FULL-1 | 通過 |
| 首頁大廳面板 | 完整對局與登出 | `tests/lobby/roundtrip.ui.ts` | LOBBY-UI | 通過 |
| 缺口：尚未部署 | — | — | — | 無自動測試，見 `docs/lobby-sso.md` |

- `tests/lobby/roundtrip.ui.ts` 需要 game-lobby 的 `public/`（`LOBBY_PUBLIC`），CI 未執行。
