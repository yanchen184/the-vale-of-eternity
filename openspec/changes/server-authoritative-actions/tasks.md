# Tasks

## 1. 前置整理（不需 Blaze）

- [ ] 1.1 `MultiplayerGame.tsx` 的直接寫入與 `updateGameRoom` 呼叫改成具名服務方法
- [ ] 1.2 `EffectProcessor` 的召喚效果改由 `tameCard` 內執行
- [ ] 1.3 `artifact-processor.ts` 與動作紀錄改由服務方法寫入
- [ ] 1.4 `adjustPlayerScore` 改為具名動作或移除

## 2. 函式與規則（emulator 驗證）

- [ ] 2.1 `functions/`：`gameAction` callable、方法白名單、uid 檢查、esbuild 打包服務程式
- [ ] 2.2 只准伺服器寫入的規則版本
- [ ] 2.3 用戶端建置參數切換呼叫方式
- [ ] 2.4 emulator 測試（直接寫入被拒、冒充被拒、既有服務測試經函式執行）與 CI

## 3. 上線（需尊上決定）

- [ ] 3.1 專案升級 Blaze，設定預算警示
- [ ] 3.2 預設服務帳戶授予 Service Account Token Creator
- [ ] 3.3 在沒有進行中房間時，同時部署規則、函式與前端