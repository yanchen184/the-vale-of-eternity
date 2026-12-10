# Tasks

## 1. 前置整理（不需 Blaze）

- [x] 1.1 `MultiplayerGame.tsx` 的 `updateGameRoom` 呼叫改成具名服務方法（`setScoreModalVisible`、`clearScoreGainEffect`），`updateGameRoom` 已移除；頁面剩下的直接寫入只在開發測試面板，伺服器模式不顯示該面板
- [x] 1.2 召喚效果由 `tameCard` 依 `src/lib/card-scoring.ts` 在交易內計算，伺服器模式在函式內執行；`effect-processor.ts` 只剩開發測試面板使用
- [x] 1.3 `artifact-processor.ts` 只由 `useArtifact` 服務方法呼叫；`game-log-service.ts` 沒有呼叫端
- [x] 1.4 移除 `adjustPlayerScore`、`togglePlayerFlip`；分數由 `src/lib/card-scoring.ts` 自動計算，翻面由分數推得
- [x] 1.5 需要玩家選擇的卡牌效果：W010、E005、E011、D007、F013、F014、W007、E003、E007、E010、E012 由 `tameCard`、`processResolutionCard` 依 `src/lib/choice-effects.ts` 驗證並結算
- [x] 1.6 複製類效果 A008、D008 依 `src/lib/choice-effects.ts` 驗證並結算，被複製的效果需要選擇時再選一次
- [x] 1.7 需要新流程的效果：A005（排序後逐張發動，CHOICE-12～14）、W011、D003～D006（被指定的玩家選擇棄牌，`resolveHunterDiscard`、逾時 `expireHunterDiscard`，CHOICE-11～11c）

## 2. 函式與規則（emulator 驗證）

- [x] 2.1 `functions/`：`gameAction` callable、方法白名單、uid 檢查、esbuild 打包服務程式
- [x] 2.2 只准伺服器寫入的規則版本 `database.rules.server.json`
- [x] 2.3 用戶端以 `VITE_SERVER_ACTIONS=true` 切換呼叫方式
- [x] 2.4 emulator 測試（直接寫入被拒、冒充被拒、既有服務測試經函式執行、同時送出）與 CI
- [x] 2.5 交易內拋出的錯誤在資料變動重跑時也會回傳給呼叫端（`runGuardedTransaction`）

## 3. 上線（需尊上決定）

- [ ] 3.1 專案升級 Blaze，設定預算警示
- [ ] 3.2 預設服務帳戶授予 Service Account Token Creator
- [ ] 3.3 在沒有進行中房間時，同時部署規則、函式與以 `VITE_SERVER_ACTIONS=true` 建置的前端
