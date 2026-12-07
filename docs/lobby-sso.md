# 永恆山谷接入遊戲王大廳帳號

玩家在遊戲首頁以遊戲王大廳帳號登入，名稱固定為大廳暱稱。

```
首頁 → 大廳 SDK 取票證（aud=vale）→ lobbyLogin 驗簽 → 自訂 token（uid lobby-<id>）→ Firebase Auth → 建房／加入／對戰
```

## 改了什麼

| 位置 | 內容 |
|---|---|
| `functions/src/lobby.ts` | 驗票證（ES256、aud、iss、exp）、JWKS 快取 10 分鐘、換鑰時重取（60 秒內不重取）、`lobbyLogin` |
| `functions/src/index.ts` | 匯出 `lobbyLogin`；`gameAction` 對大廳帳號一律存大廳暱稱 |
| `database.rules.json` | 玩家名稱寫入後不能改；大廳帳號的名稱必須等於 `lobbyName` |
| `src/components/LobbyAccountPanel.tsx` | 首頁大廳面板：登入、進入、登出、錯誤訊息 |
| `src/pages/Home.tsx`、`src/pages/MultiplayerLobby.tsx` | 大廳玩家的名稱欄唯讀 |
| `src/services/lobby.ts`、`src/services/identity.ts` | 載入大廳 SDK、換票、登出 |
| `tests/lobby/` | 本機測試大廳與瀏覽器全流程實測 |

原本的匿名登入與自取名稱流程不變。

## 測試

| 指令 | 內容 |
|---|---|
| `npm run test:run` | 前端與 functions 單元測試 |
| `npx -y firebase-tools@15.34.0 emulators:exec --only database,auth --project demo-voe "npx vitest run --config tests/emulator/vitest.config.ts"` | 規則模式（含 LOBBY-R1 至 R4） |
| `npm --prefix functions run build` 後 `npx -y firebase-tools@15.34.0 emulators:exec --config firebase.server.json --only database,auth,functions --project demo-voe "npx vitest run --config tests/emulator/vitest.server.config.ts"` | 伺服器模式（含 LOBBY-S1 至 S6） |
| `npm run test:lobby` | 瀏覽器全流程：大廳註冊登入、兩人完整對局、改名權限、錯票、登出 |

`test:lobby` 讀 game-lobby 的 `public/`（登入頁與 SDK），預設 `C:/Users/user/workspace/game-lobby/public`，用環境變數 `LOBBY_PUBLIC` 改。截圖與 `roundtrip.json` 寫到 `docs/screenshots/lobby-sso/`。

## 部署缺口

上線前要做，本分支都沒做：

1. **部署 `lobbyLogin`**：Cloud Functions 需要 Blaze 方案；部署時設定 `LOBBY_ORIGIN=https://game.yanchen.app`。
2. **遊戲網站搬到 `https://*.yanchen.app`**：大廳 cookie、CORS 與登入後導回都只認同源或 `*.yanchen.app`。目前 GitHub Pages 網址不行。
3. **大廳 `games.json`**：`vale` 要填 `url` 與 `status`，大廳才會簽 `aud=vale` 的票證並列出遊戲。
4. **正式 Firebase 規則**：部署本分支的 `database.rules.json`。

## 未驗證與已知限制

- 未對正式大廳、正式 Firebase 專案或真實帳號測試；全部在本機假大廳與 emulator 驗證。
- 過期票證只有單元測試：假大廳不能簽過期票證。
- `tests/lobby/` 的瀏覽器實測沒有進 CI，因為需要 game-lobby 的 `public/`。
- 規則模式（`database.rules.json`，本分支要部署的）與伺服器權威模式（`database.rules.server.json` + `gameAction`，需 Blaze，未部署）的差異見下表。
- 匿名玩家改用大廳帳號後 uid 改變，看不到用匿名身分開的舊房間。
- 大廳換鑰後最多 60 秒內，帶新 `kid` 的票證可能被拒。

### 規則模式與伺服器模式的安全差異

「擋下」= emulator 測試實際寫入並收到權限錯誤；「擋不住」= 測試實際寫入成功。

| 用戶端直接寫資料庫 | 規則模式 | 測試 | 伺服器模式 | 測試 |
|---|---|---|---|---|
| 刪掉整份行動紀錄 | 擋下 | TAMP-1 | 擋下 | TAMP-S1 |
| 改寫既有紀錄的欄位 | 擋下 | TAMP-2 | 擋下 | TAMP-S1 |
| 以別人的 uid 或名稱新增紀錄 | 擋下 | TAMP-3 | 擋下（名稱取自房間） | TAMP-S3 |
| 寫入沒用到的 `actionLogs` | 擋下 | TAMP-4 | 擋下 | TAMP-S1 |
| 遊戲結束後改分數、狀態或玩家資料 | 擋下 | TAMP-6、LOBBY-FULL-1 | 未另測結束後；對局中寫分數與狀態已擋下 | TAMP-S2 |
| 對局中改自己的分數與石頭 | **擋不住** | KNOWN-1 | 擋下 | TAMP-S2 |
| 輪到的玩家改對手分數 | **擋不住** | KNOWN-2 | 擋下 | TAMP-S2 |
| 選牌階段任何成員改整個房間（例如直接設為結束） | **擋不住** | KNOWN-3 | 擋下 | TAMP-S2 |
| 觸發或清除全房閃電、計分特效 | **擋不住** | KNOWN-4 | 擋下 | TAMP-S2 |
| 刪掉單筆或截短行動紀錄 | **擋不住** | KNOWN-5 | 擋下 | TAMP-S1 |

規則模式只檢查身分與輪次，不檢查遊戲邏輯；表中「擋不住」的五項要等伺服器權威模式上線才會擋下。伺服器模式的測試在 `tests/emulator/server/tamper.test.ts`，CI 以 `emulators:exec --config firebase.server.json --only database,auth,functions` 搭配 `tests/emulator/vitest.server.config.ts` 執行；TAMP-S2 的房間改寫在行動階段測，不是選牌階段。
