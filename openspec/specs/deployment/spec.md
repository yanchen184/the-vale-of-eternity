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

### Requirement: 資料庫規則手動部署

正式 Firebase 專案 `the-vale-of-eternity` 的資料庫規則 SHALL 以 `database.rules.json`（規則模式）手動部署；workflow 不部署規則，因為 repo 沒有 Firebase 憑證。

#### Scenario: 改規則

- **WHEN** `database.rules.json` 有變更並合併
- **THEN** 由有專案權限的帳號執行 `npx -y firebase-tools@15.34.0 deploy --only database --project the-vale-of-eternity`

### Requirement: 缺口：雲端函式未部署

正式環境 SHALL 沒有 `gameAction` 與 `lobbyLogin`：專案是 Spark 方案，Cloud Functions 需要 Blaze。

#### Scenario: 伺服器模式

- **WHEN** 想啟用伺服器權威模式或票證換身分
- **THEN** 需先把專案升級為 Blaze，再部署 functions 與 `database.rules.server.json`

## Evidence and limits

| 需求 | 條件 | 測試檔 | 測試名稱 | 狀態 |
|---|---|---|---|---|
| 自動部署 | — | `.github/workflows/deploy.yml` | Health check 步驟 | 每次部署執行 |
| 網站路徑 | — | — | — | 無自動測試，依據見下 |
| 資料庫規則手動部署 | — | — | — | 無自動測試，依據見下 |
| 缺口：雲端函式未部署 | — | — | — | 無自動測試，依據見下 |

- Worker 設定在 `wrangler.toml`（custom domain `vale.yanchen.app`、靜態檔目錄 `.site`），路由邏輯在 `worker/index.js`，整理靜態檔在 `scripts/stage-site.mjs`。
- 部署需要 repo secret `CLOUDFLARE_API_TOKEN` 與 `CLOUDFLARE_ACCOUNT_ID`。
- Spark 方案由 Cloud Billing API `billingEnabled: false` 確認（2026-12-07）。
