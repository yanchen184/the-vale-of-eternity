# 永恆山谷接入遊戲王大廳帳號

遊戲只從遊戲王大廳登入，名稱固定為大廳暱稱；資料庫身分仍是 Firebase 匿名登入。

```
game.yanchen.app 卡片 → vale.yanchen.app/the-vale-of-eternity/ → 大廳 SDK session() → 已登入：開放入口、名稱=暱稱 → Firebase 匿名 uid 讀寫 RTDB
```

## 正式環境

| 項目 | 位置 |
|---|---|
| 遊戲網站 | `https://vale.yanchen.app/the-vale-of-eternity/`（Cloudflare Worker `the-vale-of-eternity`） |
| 大廳 | `https://game.yanchen.app`，`src/games.json` 的 `vale` 項目列出 `origins: ["https://vale.yanchen.app"]` |
| 資料庫 | Firebase 專案 `the-vale-of-eternity`（Spark），規則 `database.rules.json` |
| 部署 | 推 `master` → `.github/workflows/deploy.yml`；規則手動 `npx -y firebase-tools@15.34.0 deploy --only database --project the-vale-of-eternity` |

## 程式位置

| 位置 | 內容 |
|---|---|
| `src/services/lobby.ts` | 載入大廳 SDK：`session`、登入頁、登出 |
| `src/services/identity.ts` | Firebase 匿名登入；登出時先登出大廳再登出 Firebase |
| `src/components/RequireLobby.tsx` | 遊戲路徑未登入大廳時導回首頁 |
| `src/components/LobbyAccountPanel.tsx` | 首頁大廳面板 |
| `src/pages/Home.tsx`、`src/pages/MultiplayerLobby.tsx` | 名稱欄填大廳暱稱且唯讀；未登入時入口停用 |
| `tests/lobby/fakeLobby.mjs`、`tests/lobby/public/sdk/` | CI 畫面測試用的本機大廳與 SDK 副本 |
| `tests/emulator/lobby-gate.ui.ts` | GATE-1、GATE-2：入口限制、登入登出 |

## 安全邊界

- 大廳登入只是入口與暱稱來源，**不是資料庫認證**。資料庫規則以匿名 uid 判斷成員與輪次，和未接大廳前相同，沒有放寬。
- 暱稱不在伺服器端驗證：不經畫面、直接以 REST 寫資料庫的匿名用戶可自取名稱。
- 同一大廳帳號在不同瀏覽器是不同 uid，看不到另一個瀏覽器開的房間。
- 規則模式的已知竄改缺口 KNOWN-1 至 KNOWN-5 見 `openspec/specs/rooms-and-setup/spec.md`。

## 要讓大廳帳號成為資料庫身分需要什麼

| 做法 | 需要 |
|---|---|
| 部署 `functions/src/lobby.ts` 的 `lobbyLogin`（驗 ES256 票證 → 自訂 token） | Blaze 方案（Cloud Functions） |
| 在別處簽 Firebase 自訂 token | 服務帳號金鑰 |
| Identity Platform OIDC 直接信任大廳 | Identity Platform（需計費） |

三者目前都沒做。`lobbyLogin` 的程式與測試保留在 repo，前端不呼叫。

## 測試

| 指令 | 內容 |
|---|---|
| `npx vitest run` | 前端單元測試 |
| `npx -y firebase-tools@15.34.0 emulators:exec --only database,auth --project demo-voe "npx playwright test --config tests/emulator/playwright.config.ts"` | 畫面測試（含 GATE-1、GATE-2），自動啟動 `fakeLobby.mjs` 與 vite |

## 規則模式與伺服器模式的安全差異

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
