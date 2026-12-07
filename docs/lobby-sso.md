# 永恆山谷接入遊戲王大廳帳號

遊戲只從遊戲王大廳登入。對局伺服器（Cloudflare Worker + Durable Object）直接驗大廳票證，玩家身分就是大廳帳號 id，名稱固定為大廳暱稱。

```
game.yanchen.app 卡片 → vale.yanchen.app/the-vale-of-eternity/ → 大廳 SDK 取票證 → WebSocket /api/ws hello → GameRoom 驗票（JWKS、aud=vale、jti 一次性）→ 以大廳 id 送動作、訂閱房間
```

## 正式環境

| 項目 | 位置 |
|---|---|
| 遊戲網站 | `https://vale.yanchen.app/the-vale-of-eternity/`（Cloudflare Worker `the-vale-of-eternity`，設定 `wrangler.toml`） |
| 對局伺服器 | 同一個 Worker 的 `/api/ws`，轉給 Durable Object `GameRoom`（SQLite 儲存） |
| 大廳 | `https://game.yanchen.app`，`src/games.json` 的 `vale` 項目列出 `origins: ["https://vale.yanchen.app"]` |
| 部署 | 推 `master` → `.github/workflows/deploy.yml`（`npm run deploy`） |

## 程式位置

| 位置 | 內容 |
|---|---|
| `worker/index.ts` | 靜態檔、SPA 路由；`/api/ws` 檢查 Origin 後轉給 `GameRoom` |
| `worker/game-room.ts` | WebSocket 連線、hello 驗票、訂閱推送、狀態寫入 SQLite |
| `worker/lobby-ticket.ts` | ES256 票證驗證：`iss`、`aud`、`exp`、`iat`、`sub`、`jti`；JWKS 快取 10 分鐘，遇未知 `kid` 重抓（間隔至少 1 分鐘） |
| `worker/ticket-ledger.ts` | 已用過的 `jti`，到期後清除 |
| `worker/game-server.ts` | 動作白名單、身分檢查、讀取權限 |
| `src/services/game-connection.ts` | 用戶端 WebSocket：向大廳取票證後送 hello |
| `src/services/lobby.ts` | 載入大廳 SDK：`session`、票證、登入頁、登出 |
| `src/services/identity.ts` | 玩家 id = 伺服器驗票後回傳的大廳 id；登出時先登出大廳再關閉連線 |
| `src/components/RequireLobby.tsx` | 遊戲路徑未登入大廳時導回首頁 |
| `tests/lobby/fakeLobby.mjs`、`tests/lobby/public/sdk/` | 畫面測試用的本機大廳與 SDK 副本 |

## 安全邊界

- 用戶端沒有直接寫資料的通道，只能送白名單內的遊戲動作；動作的 `playerId` 必須等於驗票得到的大廳 id。
- 票證的 `jti` 只能用一次；驗票失敗或重放時回 `error` 並以 1008 關閉連線。
- 只有房間成員讀得到房間；房號索引與根節點誰都讀不到。
- 玩家名稱取自大廳暱稱，用戶端傳入的名稱不採用。
- 同一大廳帳號在不同瀏覽器是同一個玩家 id。

## 測試

| 指令 | 內容 |
|---|---|
| `npx vitest run` | 前端單元測試 |
| `npm run test:server` | 對局伺服器與票證驗證（`tests/server/*.test.ts`） |
| `npx playwright test --config tests/server/playwright.config.ts` | 畫面測試：自動啟動 `fakeLobby.mjs` 與 `wrangler dev`（`tests/server/wrangler.ui.toml`） |

| 測試 | 驗證內容 |
|---|---|
| `lobby-ticket.test.ts` | 竄改、過期、錯 `aud`／`iss`、缺 `jti`、`alg: none`、未知 `kid`、換鑰 |
| `ticket-ledger.test.ts` | 同一 `jti` 第二次被拒；到期清除；重建後仍記得 |
| `server-actions.test.ts` SRV-1～13 | 讀取權限、冒用 `playerId`、外人送動作、白名單、同時送出 |
| `action-log.test.ts` LOG-1、LOG-2 | 行動紀錄只記自己的身分與名稱 |
| `lobby-full-game.test.ts` LOBBY-FULL-1 | 兩個大廳帳號打完一局，結束後改不了結果 |
| `lobby-gate.ui.ts` GATE-1、GATE-2 | 未登入入口停用；登入顯示暱稱；登出 |
