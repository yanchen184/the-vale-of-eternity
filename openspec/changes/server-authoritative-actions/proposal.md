# 伺服器權威的遊戲動作（已實作，未部署）

## Why

`database.rules.json` 只檢查身分與輪次，不檢查遊戲邏輯（見 `rooms-and-setup` 規格「規則的限制」）。成員可以直接改自己的分數與石頭，輪到的玩家可以直接改共用狀態。規則語言無法表達召喚費用、免費召喚連鎖、結算效果，要擋住只能讓遊戲邏輯在伺服器執行，用戶端不能直接寫房間。

## What Changes

- 新增 Cloud Functions（v2 callable）`gameAction({ method, args })`：方法白名單、驗證 `request.auth.uid` 等於參數中的 playerId，伺服器執行現有 `multiplayerGameService`。
- 新增只准伺服器寫入的規則版本：`games/` 與 `roomCodes/` 的寫入改為只有伺服器身分可寫，成員維持可讀。
- 用戶端改成呼叫 `gameAction`，以建置參數切換，未啟用時維持目前直接寫入的模式。
- 頁面與效果處理器目前直接寫資料庫的地方（見 design.md「盤點」）必須先收進服務方法，才能切換。

## Impact

- 需要 Blaze 付費方案（Cloud Functions 只能在 Blaze 部署）。
- 規則與函式必須一起部署；切換時進行中的房間無法繼續（見 design.md「遷移限制」）。
- 每個動作多一次 HTTPS 往返，冷啟動時延遲更高。
- 本分支已實作函式、規則與用戶端切換，並以 emulator 驗證；沒有部署，正式環境仍是直接寫入模式。