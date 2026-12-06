# 永恆山谷 OpenSpec 基線報告

起始基準 `5cb4b96`；規格已更新為分支 `yanchen184/chore-openspec-current-state` 的行為。驗證日期 2026-12-04 至 2026-12-05。規格在 `openspec/specs/`，共七份；每份末尾有需求對測試的對照表。

**現況：兩人可以從畫面打進第 2 回合，但遊戲不會結束，4 人局第 9 回合會卡在選牌，而且目前沒有線上版本。**

**修正後（分支 `yanchen184/chore-openspec-current-state`）：召喚收費與降費、石頭上限 4 顆、撤銷召喚退款、第 10 回合或 60 分結束、牌庫不足洗回棄牌、最終分數採計分軌與同分判定，常見桌機與手機尺寸的操作按鈕不再被遮住；免費召喚（龍蛋、幼年森靈）、貝爾芬格固定費用、單人房石頭上限，以及兩條結束結算路徑一致；免費召喚連鎖無法完成的目標不能選（FREE-6），首頁創建、加入遊戲改用多人房間格式（UI-3）；召喚、收回、拿丟石頭、處理結算牌、結束回合與結束結算改為單筆交易，同時或重複送出只生效一次（CONC-1..7），結算階段不能召喚（ACT-7）；多人模式改用匿名登入 uid 當 playerId，加上 `database.rules.json`，冒充別的玩家、非成員讀寫、非輪到時改共用狀態都會被拒絕（AUTH-1..10）。4 人局透過服務方法打完 10 回合（FULL-1），2 人局只靠畫面打完 10 回合（UI-7），3、4 人畫面、重新整理還原與擴充版完整一局也從畫面驗過（TABLE-3、TABLE-4、RECONNECT-1、EXP-1），都在本機 emulator。尚未合併、未部署。**

## 來源與部署版本

| 對象 | 結果 |
|---|---|
| 原始碼 | `yanchen184/the-vale-of-eternity`，`master` 為 `5cb4b96` |
| `https://yanchen184.github.io/the-vale-of-eternity/` | 404，GitHub Pages 未啟用 |
| 最後一次成功部署 | `541b1a5`，2026-01-08 |
| 最近一次部署 | `5cb4b96`，2026-09-12，建置成功、部署失敗 |
| 其他線上網址 | **未確認**；查過的 yanchen.app 子網域、`web.app`、`pages.dev` 都沒找到本遊戲 |
| 正式 Realtime Database 的規則與資料 | **未確認**；本分支新增 `database.rules.json`，只在本機 emulator 驗過，未部署 |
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
| 石頭上限 | 4 顆 | 已修：行動階段輪到的人才能拿，上限 4 顆、赫斯提亞 +2；超過時須先丟；單人房同樣套用（ACT-4、LIMIT-1..5） |
| 降低召喚費用 | 場上牌的降費效果；固定費用不受降費影響 | 已修 A002、A006（COST-1..4）與貝爾芬格 DLC_F006 固定付 1（COST-5..7） |
| 免費召喚 | 龍蛋、幼年森靈免費召喚手牌 | 已修（FREE-1..6）；龍蛋手牌沒有龍卡時兩版都拒絕召喚，連鎖無法完成的目標不能選（Wiki、fr:365、art:52） |
| 結束 | 60 分或第 10 回合 | 已修（ROUND-2、FULL-1） |
| 牌庫用完 | 洗回棄牌 | 已修（ROUND-3、ROUND-4、ROUND-4b） |
| 最終分數 | 計分軌累積；同分比場上牌數 | 已修（SCORE-1、SCORE-2、UI-7）；結束畫面原本名稱顯示 Unknown，已改由計分結果帶出玩家名稱 |
| 牌效果 | 全部執行 | 70 張中 14 張有自動效果（CARD-1） |
| 神器擴充 | 加入 28 張牌、80 分結束 | 沒有加牌（ROOM-6）；80 分結束已修（ROUND-2b） |

## 驗證結果

| 項目 | 結果 |
|---|---|
| OpenSpec 2.3.0 嚴格驗證 | ✅ 7 份通過 |
| 多人服務測試（本機 emulator，套用資料庫規則） | ✅ 84/84，含 4 人完整對局 FULL-1、COST、FREE、UNDO、LIMIT、RES、CONC（同時操作）、AUTH（身分與授權） |
| 畫面流程測試（本機 emulator，匿名登入 + 資料庫規則） | ✅ 11/11：`current-state.ui.ts` 7、`table.ui.ts` 4 |
| 單元測試（`npx vitest run`） | ✅ 398/398 |
| 型別檢查、建置 | ✅ 通過 |
| `npm run lint` | ⚠️ 161 個既有問題（原 179），本分支沒有新增 |
| PR CI（`.github/workflows/ci.yml`） | 單元測試、建置、OpenSpec、emulator 服務與畫面測試；lint 因既有問題未納入 |
| 既有 E2E | 未執行，會寫入正式資料庫 |

標「缺口」的測試斷言目前的錯誤行為，所以通過代表缺口仍在。

單元測試原有 3 個失敗都在 `useGameStore`：單人引擎 `initGame` 的 `forceTestCardsInMarket` 預設為 true，開局手牌會放入小惡魔 F002，測試期望空手牌。實際的單人入口走多人服務（`isSinglePlayer: true`，LIMIT-5），這個引擎只有沒有連結的 `/gameboard` 在用；預設改為 false，測試設定仍可明確傳入 true。

lint 失敗的根因：部署 workflow 沒有跑 lint，錯誤一直累積；另外 `coverage/` 產物也被掃到。已把 `coverage` 加入忽略。逐檔和 `master` 比對：本分支改過的檔案問題數都沒有增加，新增的檔案為 0；剩下 161 個是 `master` 就有的問題（最多的是 `src/pages/MultiplayerGame.tsx` 57 個）。

重跑指令（在 repo 根目錄，會自動啟動並關閉本機資料庫）：

```bash
firebase emulators:exec --only database,auth --project demo-voe "npx vitest run --silent --config tests/emulator/vitest.config.ts"
firebase emulators:exec --only database,auth --project demo-voe "npx playwright test --config tests/emulator/playwright.config.ts current-state.ui.ts"
firebase emulators:exec --only database,auth --project demo-voe "npx playwright test --config tests/emulator/playwright.config.ts table.ui.ts"
npx -y @fission-ai/openspec@2.3.0 validate --specs --strict --no-interactive
```

本次未附資料庫截圖，原因：測試只寫入本機 emulator，結束時資料沒有保留。

## 跨遊戲教訓

| 可重用原則 | 證據 |
|---|---|
| 測試名稱帶條件編號，才能機械核對需求與測試 | 本專案規格裡的編號都對到測試；海鹽與紙用同一做法 |
| 按鈕可見不代表點得到，要在常見尺寸實際點 | 本專案 UI-5；詐賭巫師用 `elementFromPoint` 確認觸控落點 |
| 連線與建置成功不等於有可用的網站，要開網址確認 | 本專案 Pages 建置成功但網址 404；詐賭巫師有「連線成功不等於可用」 |
| 測試要先確認連到哪個資料庫 | 本專案的開發伺服器直連正式庫；海鹽與紙的線上測試也因此沒有執行 |
| Realtime Database 不保存空陣列，讀回後要補預設值 | 本專案 RES-2、SCORE-2、UI-4 |
| 同一個動作只留一條規則路徑 | 本專案 `finishResolution` 與 `passTurn` 原本結果不同，合併後由 RES-4、RES-5、RES-6 驗證 |
| 先檢查再寫入，失敗時才不會留下改到一半的資料 | 本專案 ACT-5、ACT-6 |
| 測試要確認規則真的有套用，不只是連得上 | 本專案 emulator 原本用 `ns=demo-voe`，規則只套用在 `demo-voe-default-rtdb`，測試全過但沒檢查規則；改 namespace 後由 AUTH-1 擋住 |
| 加上授權規則後，一次操作中途換人的多筆寫入會卡住 | 本專案選牌結束時先切到行動階段、再寫其他玩家的牌被拒絕（ROUND-4），改成同一筆寫入 |
| 回合制遊戲要測到最後一回合，並算牌夠不夠 | 本專案 ROUND-2、ROUND-4 |

後六條目前只有本專案的證據。

## 未驗

- 70 張牌的費用、分數與文字是否和實體牌一致；14 張已實作效果的逐張結果。
- 網路中斷的重連（RECONNECT-1 只測重新整理）；UI-7、EXP-1 打法固定，不涵蓋各牌效果的選擇。
- 各神器效果；擴充模式仍是 70 張基本牌（ROOM-6）。
- 舊的單人引擎（`src/lib/single-player-engine.ts`，只有 `/gameboard` 在用）沒有套用本分支的費用、上限與免費召喚規則。
- 161 個既有 lint 問題。
- 規則只檢查身分與輪次，不檢查遊戲邏輯：成員隨時可改自己的分數與石頭，輪到的玩家可直接寫共用狀態。完全防止需把遊戲邏輯移到 Cloud Functions（需 Blaze 付費方案），本分支只寫了提案（`openspec/changes/server-authoritative-actions`），沒有實作。
- 龍蛋 D001 印刷費用（資料為 0，Wiki 寫龍卡降為 3）未對照實體牌。
- `npm ci` 回報 37 個套件弱點（7 個 critical），沒有逐一確認是否影響正式網站。

## 待決

- 是否重新啟用 GitHub Pages。合併到 `master` 會觸發部署 workflow。
- 上線前須依序：在 Firebase 主控台啟用匿名登入 → 用 Firebase CLI 部署 `database.rules.json`（本分支未執行）→ 再部署前端。先部署前端而規則未上，冒充問題仍在；先上規則而沒啟用匿名登入，多人模式無法登入。部署前建立的房間沒有 `roomCodes` 索引，無法以房號加入。
- 遊戲要完全照原版規則，還是保留玩家手動調整石頭、分數與效果的做法。目前費用、上限與結束為自動；手動丟石頭只在超過上限時開放，避免和自動扣款重複。
- 以下規則無法從規則書與程式確定，暫依目前實作：放逐目前免費（原版要付回合數的石頭）；付款組合由系統選，玩家不能指定；拿石頭與退款不扣銀行庫存；撤銷召喚不回復召喚效果；場上牌數相同時並列。
