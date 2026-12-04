# 永恆山谷 OpenSpec 基線報告

程式基準 `5cb4b96`，驗證日期 2026-12-04 至 2026-12-05。規格在 `openspec/specs/`，共七份；每份末尾有需求對測試的對照表。

**現況：兩人可以從畫面打進第 2 回合，但遊戲不會結束，4 人局第 9 回合會卡在選牌，而且目前沒有線上版本。**

**修正後（分支 `yanchen184/chore-openspec-current-state`）：召喚收費、第 10 回合或 60 分結束、牌庫不足洗回棄牌；4 人局在本機 emulator 從第 1 回合打到第 10 回合結束（FULL-1）。尚未合併、未部署。**

## 來源與部署版本

| 對象 | 結果 |
|---|---|
| 原始碼 | `yanchen184/the-vale-of-eternity`，`master` 為 `5cb4b96` |
| `https://yanchen184.github.io/the-vale-of-eternity/` | 404，GitHub Pages 未啟用 |
| 最後一次成功部署 | `541b1a5`，2026-01-08 |
| 最近一次部署 | `5cb4b96`，2026-09-12，建置成功、部署失敗 |
| 其他線上網址 | **未確認**；查過的 yanchen.app 子網域、`web.app`、`pages.dev` 都沒找到本遊戲 |
| 正式 Realtime Database 的規則與資料 | **未確認**；repo 沒有規則檔，也沒有連線測試 |
| 專案版本號 | 不一致：`package.json` 2.0.0、`APP_VERSION` 1.1.2、`/play` 頁 v3.0.0、多人服務 v4.27.0 |

## 原版規則來源

| 規則 | 來源 |
|---|---|
| 基本版 | [法文規則書](https://cdn.shopify.com/s/files/1/0354/4137/7413/files/the-vale-of-eternity-regle-du-jeu.pdf)（2023，12 頁） |
| 神器擴充 | [英文規則書](https://renegadegamestudios.com/content/File%20Storage%20for%20site/Rulebooks/Vale%20of%20Eternity/VoE_ArtifactsExp_Rulebook_WEB.pdf)（2024，2 頁） |

`docs/specs/MVP_SPEC.md`、`GAME_FLOW.md`、`START.md` 彼此矛盾，也和程式不符，沒有當成規則來源。

| 項目 | 原版 | 目前程式 |
|---|---|---|
| 選牌、場地格數、起始分 | 蛇形選牌；格數等於回合數；依座位 1–4 分 | 與原版相同 |
| 召喚費用 | 必須付石頭，不找零 | 已修：自動付出溢付最少的組合（ACT-3、ACT-3b） |
| 石頭上限 | 4 顆 | 無上限，任何時候可從銀行拿（ACT-4） |
| 結束 | 60 分或第 10 回合 | 已修（ROUND-2、FULL-1） |
| 牌庫用完 | 洗回棄牌 | 已修（ROUND-3、ROUND-4、ROUND-4b） |
| 最終分數 | 計分軌累積 | 覆蓋累積分數（SCORE-1） |
| 牌效果 | 全部執行 | 70 張中 14 張有自動效果（CARD-1） |
| 神器擴充 | 加入 28 張牌、80 分結束 | 沒有加牌（ROOM-6）；80 分結束已修（ROUND-2b） |

## 驗證結果

| 項目 | 結果 |
|---|---|
| OpenSpec 2.3.0 嚴格驗證 | ✅ 7 份通過 |
| 多人服務測試（本機 emulator） | ✅ 46/46，含 4 人完整對局 FULL-1 |
| 付款與換回合單元測試 | ✅ 15/15 |
| 畫面流程測試（本機 emulator） | ✅ 5/5 |
| 型別檢查、建置 | ✅ 通過；主 bundle 663.61 kB |
| 既有單元測試 | ❌ 6 個失敗，另有 2 個檔案無法載入；與修正前 `8948ccd` 相同 |
| `npm run lint` | ❌ 151 errors、29 warnings；本次新增的檔案沒有錯誤 |
| 既有 E2E | 未執行，會寫入正式資料庫 |

標「缺口」的測試斷言目前的錯誤行為，所以通過代表缺口仍在。

既有單元測試的失敗原因：`src/test/test-helpers.ts` 引用不存在的 `@/lib/game-engine`；圖片對應有 98 筆而測試期望 70；`useGameStore` 的手牌、階段與回合和測試期望不同。

重跑指令（在 repo 根目錄，會自動啟動並關閉本機資料庫）：

```bash
firebase emulators:exec --only database --project demo-voe "npx vitest run --silent --config tests/emulator/vitest.config.ts"
firebase emulators:exec --only database --project demo-voe "npx playwright test --config tests/emulator/playwright.config.ts"
npx -y @fission-ai/openspec@2.3.0 validate --specs --strict --no-interactive
```

本次未附資料庫截圖，原因：測試只寫入本機 emulator，結束時資料沒有保留。

## 跨遊戲教訓

| 可重用原則 | 證據 |
|---|---|
| 測試名稱帶條件編號，才能機械核對需求與測試 | 本專案 35 個編號都對到測試；海鹽與紙用同一做法 |
| 按鈕可見不代表點得到，要在常見尺寸實際點 | 本專案 UI-5；詐賭巫師用 `elementFromPoint` 確認觸控落點 |
| 連線與建置成功不等於有可用的網站，要開網址確認 | 本專案 Pages 建置成功但網址 404；詐賭巫師有「連線成功不等於可用」 |
| 測試要先確認連到哪個資料庫 | 本專案的開發伺服器直連正式庫；海鹽與紙的線上測試也因此沒有執行 |
| Realtime Database 不保存空陣列，讀回後要補預設值 | 本專案 RES-2、SCORE-2、UI-4 |
| 同一個動作只留一條規則路徑 | 本專案 `finishResolution` 與 `passTurn` 的結果不同（RES-4、RES-5） |
| 先檢查再寫入，失敗時才不會留下改到一半的資料 | 本專案 ACT-5、ACT-6 |
| 回合制遊戲要測到最後一回合，並算牌夠不夠 | 本專案 ROUND-2、ROUND-4 |

後四條目前只有本專案的證據。

## 未驗

- 70 張牌的費用、分數與文字是否和實體牌一致；14 張已實作效果的逐張結果。
- 從畫面連續打到第 10 回合；3、4 人與手機尺寸的畫面流程；斷線重連。FULL-1 只透過服務方法打完。
- 遊戲結束後的最終計分與結算視窗：仍有 SCORE-1、SCORE-2 缺口，現在玩家會實際碰到。
- 降低召喚費用的效果（REDUCE_COST、FREE_SUMMON）在多人召喚付款中沒有套用。
- 擴充模式的完整一局與各神器效果。
- `npm ci` 回報 37 個套件弱點（7 個 critical），沒有逐一確認是否影響正式網站。

## 待決

- 是否重新啟用 GitHub Pages。合併到 `master` 會觸發部署 workflow。
- 遊戲要完全照原版規則，還是保留玩家手動調整石頭、分數與效果的做法。結束條件與費用已改為自動；石頭上限（ACT-4）未改。玩家若照舊手動把石頭還給銀行當作付款，會再被自動扣一次。
