# deployment

## Purpose

建置與 Cloudflare Worker 部署。本檔描述目前行為；名稱以「缺口」開頭的需求是已知限制，不是目標，修正時應改寫。

## Requirements

### Requirement: 自動部署

推送到 `master` 時，`.github/workflows/deploy.yml` SHALL 執行 `npm ci`、`npm run deploy`（建置、整理到 `.site/the-vale-of-eternity/`、`wrangler deploy`），再檢查正式網址。部署不執行測試；測試在 PR 的 CI 執行。

#### Scenario: 推送 master

- **WHEN** 有 commit 推送到 `master`
- **THEN** Worker `the-vale-of-eternity` 更新，`https://vale.yanchen.app/the-vale-of-eternity/` 與 `/the-vale-of-eternity/multiplayer` 回應 200 且內容含 `<div id="root">`

### Requirement: 網站路徑

建置結果 SHALL 以 `/the-vale-of-eternity/` 為根路徑；Worker 把 `/` 導向 `/the-vale-of-eternity/`，根路徑下沒有副檔名的 GET 回傳 `index.html`，其他找不到的路徑回 404。

#### Scenario: 直接開子路徑

- **WHEN** 開啟 `https://vale.yanchen.app/the-vale-of-eternity/multiplayer/<房間>`
- **THEN** 回傳遊戲頁，由前端路由處理

#### Scenario: 開根網址

- **WHEN** 開啟 `https://vale.yanchen.app/`
- **THEN** 302 導向 `/the-vale-of-eternity/`

### Requirement: 對局伺服器

同一個 Worker SHALL 在 `/api/ws` 提供對局伺服器：只接受 WebSocket 升級，`Origin` 必須在 `ALLOWED_ORIGINS`（正式為 `https://vale.yanchen.app`）內，通過後轉給以 `idFromName('global')` 取得的 Durable Object `GameRoom`。對局狀態存在該 Durable Object 的 SQLite，不使用其他資料庫服務。`/api/` 下的其他路徑回 404。

#### Scenario: 非 WebSocket 請求

- **WHEN** 以一般 GET 開啟 `https://vale.yanchen.app/api/ws`
- **THEN** 回 426

#### Scenario: 其他來源

- **WHEN** `Origin` 不是 `https://vale.yanchen.app` 的 WebSocket 升級請求
- **THEN** 回 403

## Evidence and limits

| 需求 | 條件 | 測試檔 | 測試名稱 | 狀態 |
|---|---|---|---|---|
| 自動部署 | — | `.github/workflows/deploy.yml` | Health check 步驟 | 每次部署執行 |
| 網站路徑 | — | — | — | 無自動測試，依據見下 |
| 對局伺服器 | 426、403 | `.github/workflows/deploy.yml` | Health check 步驟 | 每次部署執行 |

- Worker 設定在 `wrangler.toml`（custom domain `vale.yanchen.app`、靜態檔目錄 `.site`），路由邏輯在 `worker/index.ts`，Durable Object 在 `worker/game-room.ts`，整理靜態檔在 `scripts/stage-site.mjs`。
- 部署需要 repo secret `CLOUDFLARE_API_TOKEN` 與 `CLOUDFLARE_ACCOUNT_ID`。
- 畫面測試以 `wrangler dev` 跑同一個 Worker 與 Durable Object（`tests/server/wrangler.ui.toml`），涵蓋 WebSocket 連線與靜態檔路由，但不涵蓋正式網域與 `ALLOWED_ORIGINS` 的正式值。
- `npm run dev`（vite）沒有 `/api/ws`，多人與單人對局都需要對局伺服器。
