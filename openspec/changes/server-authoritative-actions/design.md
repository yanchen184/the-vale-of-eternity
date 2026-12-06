# 設計：伺服器權威的遊戲動作

## 盤點（本分支程式碼）

| 位置 | 直接寫入資料庫的呼叫數 | 切換前要做的事 |
|------|----------------------|----------------|
| `src/services/multiplayer-game.ts` | 88 | 原樣在伺服器執行 |
| `src/services/effect-processor.ts` | 12 | 由 `MultiplayerGame.tsx` 召喚後直接呼叫；改成在 `tameCard` 內由伺服器執行 |
| `src/services/artifact-processor.ts` | 4 | 改由服務方法呼叫 |
| `src/pages/MultiplayerGame.tsx` | 4（另有 `updateGameRoom` 通用寫入） | 收進具名服務方法 |
| `src/services/game-log-service.ts` | 1 | 動作紀錄改由伺服器寫 |

`MultiplayerGame.tsx` 呼叫 36 個 `multiplayerGameService` 方法。其中 `updateGameRoom`（任意欄位寫入）與 `adjustPlayerScore`（手動改分）在伺服器模式下不能開放，需改成具名動作或移除。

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

## Emulator 驗證計畫

- `firebase.json` 加 `functions` emulator，測試以 `emulators:exec --only database,auth,functions --project demo-voe` 執行，與正式專案隔離。
- 測試案例：
  - 成員直接寫 `games/` 被拒；經 `gameAction` 召喚成功且扣費正確。
  - playerId 與 uid 不符被拒；不在白名單的方法被拒。
  - 現有 `tests/emulator` 的服務方法測試改經 `gameAction` 執行，結果不變。
- CI 的 emulator 工作要安裝函式相依套件並建置 `functions/`。