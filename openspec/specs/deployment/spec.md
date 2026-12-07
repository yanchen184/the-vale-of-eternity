# deployment

## Purpose

建置與 GitHub Pages 部署。程式基準為 `5cb4b96`。本檔描述目前行為；名稱以「缺口」開頭的需求是已知錯誤，不是目標，修正時應改寫。

## Requirements

### Requirement: 自動部署

推送到 `main` 或 `master` 時，workflow SHALL 建置並部署到 GitHub Pages，且不執行測試。

#### Scenario: 推送 master

- **WHEN** 有 commit 推送到 `master`
- **THEN** 依序執行 `npm ci`、`npm run build`、上傳與部署

### Requirement: 網站路徑

建置結果 SHALL 以 `/the-vale-of-eternity/` 為根路徑。

#### Scenario: 建置

- **WHEN** 以 `vite.config.js` 建置
- **THEN** 資源路徑以 `/the-vale-of-eternity/` 開頭

### Requirement: 缺口：沒有線上版本

GitHub Pages 目前 SHALL 沒有可用的遊戲網站。

#### Scenario: 開啟網址

- **WHEN** 開啟 `https://yanchen184.github.io/the-vale-of-eternity/`
- **THEN** 回應 404

## Evidence and limits

| 需求 | 條件 | 測試檔 | 測試名稱 | 狀態 |
|---|---|---|---|---|
| 自動部署 | — | — | — | 無自動測試，依據見下 |
| 網站路徑 | — | — | — | 無自動測試，依據見下 |
| 缺口：沒有線上版本 | — | — | — | 無自動測試，依據見下 |

- 自動部署由 workflow 內容與 run 34688277074 確認：build 成功，deploy 失敗。
- 404 於 2026-12-05 以 curl 確認。
- 網站根路徑由設定檔與本機建置確認。
