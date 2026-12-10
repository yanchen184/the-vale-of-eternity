# 設計：伺服器權威的遊戲動作

## 盤點（本分支程式碼）

| 位置 | 直接寫入資料庫的呼叫數 | 切換前要做的事 |
|------|----------------------|----------------|
| `src/services/multiplayer-game.ts` | 88 | 原樣在伺服器執行 |
| `src/services/effect-processor.ts` | 12 | 只剩開發測試面板呼叫；召喚與結算計分改由 `tameCard` 與結算方法依 `src/lib/card-scoring.ts` 執行 |
| `src/services/artifact-processor.ts` | 4 | 改由服務方法呼叫 |
| `src/pages/MultiplayerGame.tsx` | 4（另有 `updateGameRoom` 通用寫入） | 收進具名服務方法 |
| `src/services/game-log-service.ts` | 1 | 動作紀錄改由伺服器寫 |

`MultiplayerGame.tsx` 呼叫 36 個 `multiplayerGameService` 方法。其中 `updateGameRoom`（任意欄位寫入）、`adjustPlayerScore`（手動改分）與 `togglePlayerFlip`（手動翻面）已移除；分數改由 `tameCard` 與結算方法依 `src/lib/card-scoring.ts` 在交易內計算。

`multiplayer-game.ts` 只匯入 `firebase/database`、卡牌資料、`src/lib` 與效果處理模組，沒有 DOM 或 React 依賴，可以打包到 Node 執行。

## 架構

1. 用戶端匿名登入後呼叫 `gameAction({ method, args })`。
2. 函式檢查 `method` 在白名單、`args` 中的 playerId 等於 `request.auth.uid`，否則回 `permission-denied`。
3. 函式以 `createCustomToken(uid, { gameServer: true })` 產生伺服器身分，用 Firebase JS SDK 登入後執行同一份服務方法，交易與檢查照舊。
4. 規則改為 `games/$gameId` 與 `roomCodes/$code` 只有 `auth.token.gameServer === true` 可寫，成員可讀。
5. 服務程式以 esbuild 打包（`@/` 對應 `src/`）到 `functions/`，維持單一份遊戲邏輯。
6. 用戶端以建置參數切換：未啟用時照舊直接寫入，現有 Spark 方案部署不受影響。

另一個做法是函式改用 Admin SDK 寫入（不經規則，不需要產生 token），但服務方法要改寫成 Admin SDK 的 API，與用戶端分成兩份邏輯。

## 成本

依 [Firebase 價格頁](https://firebase.google.com/pricing) 與 [Cloud Functions FAQ](https://firebase.google.com/docs/functions/faq-and-troubleshooting)：

- Cloud Functions 需要 Blaze 方案，專案要綁信用卡。
- 每月免費：200 萬次呼叫、400,000 GB-秒、200,000 CPU-秒、5 GB 對外流量；超過後每百萬次呼叫 0.40 美元。
- 免費額度以帳單帳戶計算，同一帳單帳戶下的專案共用。

一局約數百個動作（每次選牌、召喚、拿石頭、結束回合各一次），免費額度的呼叫次數可支撐數千局；實際用量未量測。

## 遷移限制

- 正式環境的函式用預設服務帳戶產生 custom token，該帳戶需要 `iam.serviceAccounts.signBlob` 權限（「Service Account Token Creator」角色），見 [Create Custom Tokens](https://firebase.google.com/docs/auth/admin/create-custom-tokens)。本分支未驗證正式專案的 IAM 設定。
- 規則與函式必須同一次部署：只換規則，現有用戶端全部寫入失敗；只上函式，直接寫入仍然開放。
- 切換時進行中的房間由舊版用戶端寫入，部署後無法繼續，需在沒有進行中房間時切換或公告結束。
- 已開著的舊版頁面在部署後寫入會被拒，需要重新整理。
- 冷啟動會增加閒置後第一個動作的延遲（未量測）；設定最少執行個體可避免，但會產生閒置費用。
- 單人模式（`single-player-adapter.ts`）同樣寫入 `games/`，要一併切換。

## 實作

| 檔案 | 內容 |
|------|------|
| `src/services/game-actions.ts` | 白名單 `GAME_ACTIONS`：每個方法的 playerId 參數位置、是否要求呼叫者是房間玩家 |
| `src/services/game-service.ts` | 頁面使用的服務；`VITE_SERVER_ACTIONS=true` 時白名單方法改呼叫 `gameAction`，訂閱與讀取仍直連資料庫 |
| `functions/src/index.ts` | `gameAction`（asia-southeast1）：未登入回 `unauthenticated`；方法不在白名單、參數不是陣列、gameId 格式錯誤回 `invalid-argument`；playerId 不等於 uid、不是房間玩家回 `permission-denied`；服務方法拋錯回 `failed-precondition` 並帶原訊息 |
| `functions/src/server-firebase.ts` | 以 `createCustomToken('game-server', { gameServer: true })` 登入 Firebase JS SDK |
| `functions/build.mjs` | esbuild 打包，`@/lib/firebase` 換成伺服器連線 |
| `database.rules.server.json`、`firebase.server.json` | 只准伺服器身分寫入的規則與對應的 emulator／部署設定；`firebase.json` 與 `database.rules.json` 不變 |

`runTransaction` 因資料已變而重跑更新函式時，SDK 不接更新函式拋出的錯誤，呼叫端的 promise 不會結束。服務方法改用 `runGuardedTransaction`：在更新函式內接住錯誤、中止交易，結束後再拋出。直接寫入模式同樣受益。

callable 用戶端（`@firebase/functions` 的 `encode`）把 `undefined`，包括物件與陣列內的值，編碼成 `null`。`gameAction` 呼叫服務方法前，把參數裡的 `null` 遞迴還原成 `undefined`（物件中值為 `null` 的欄位直接移除）。測試 FREE-1b 驗證這一點。

## Emulator 驗證

與正式專案隔離（`--project demo-voe`）：

| 指令 | 範圍 |
|------|------|
| `emulators:exec --config firebase.server.json --only database,auth,functions --project demo-voe "npx vitest run --config tests/emulator/vitest.server.config.ts"` | 完整對局、既有規則修正與現況測試全部經 `gameAction` 執行；`tests/emulator/server/` 測直接寫入被拒、外人讀取、未登入、冒充、白名單、非法行動、同時結束回合、同一張結算牌同時處理、同時搶最後座位 |
| `emulators:exec --only database,auth --project demo-voe "npx vitest run --config tests/emulator/vitest.config.ts"` | 直接寫入模式（現行正式設定）不受影響 |

CI 的 emulator 工作安裝並建置 `functions/` 後兩者都跑。

## 仍未處理

- 直接寫入模式（現行正式設定）的規則仍允許成員寫入自己的玩家節點，直接改資料庫的分數不會被擋；只有伺服器模式的規則擋得住（SRV-1）。
- 需要玩家選擇的卡牌效果，其選擇在直接寫入模式下只由玩家端的交易驗證，改過的用戶端可以略過；伺服器模式才由 `gameAction` 驗證（同 SRV-1）。
- W011、D003～D006 被指定的玩家選牌時，等待由 `hunterDiscard` 記錄，逾時由 `worker/game-room.ts` 的 alarm 呼叫 `expireHunterDiscard` 自動棄第一張，規格見 `openspec/specs/card-effects/spec.md`。
- `takeCoinFromBank`、`returnFieldCardToHand`、`takeCardFromMarketDiscard`、`toggleZoneBonus` 仍是玩家可呼叫的手動功能，伺服器模式也在白名單內：輪到的玩家可以拿石頭到上限、收回場上牌、拿棄牌堆的牌、切換區域加成，伺服器不檢查是否有牌效果允許。區域加成在擴充版規則是由神器購買額外區域，每次付 3、最多兩個（art:3–6、art:19），目前沒有購買流程。
- `addActionLog`、`triggerLightningEffect` 的顯示文字由用戶端提供，伺服器不檢查內容。
- 頁面開發測試面板（只在 `npm run dev`）仍直接寫資料庫，伺服器模式不顯示。
- `functions/` 的 `npm audit` 回報 `@grpc/grpc-js` 高風險（經 `firebase` 套件的 Firestore 帶入，本專案未使用 Firestore）。