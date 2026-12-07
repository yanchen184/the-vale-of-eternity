## ADDED Requirements

### Requirement: 伺服器權威模式

啟用伺服器權威模式時，用戶端 SHALL 只能透過 `gameAction` 函式改變房間；資料庫規則 SHALL 拒絕用戶端直接寫入 `games/` 與 `roomCodes/`。函式 SHALL 只接受白名單內的方法，參數中的 playerId SHALL 等於呼叫者的 uid，針對房間的動作 SHALL 要求呼叫者是該房間的玩家。

#### Scenario: 直接寫入被拒

- **WHEN** 成員以用戶端直接修改自己的分數、房間狀態或房號索引
- **THEN** 資料庫拒絕寫入，狀態不變

#### Scenario: 經函式召喚

- **WHEN** 輪到的玩家經 `gameAction` 召喚手牌
- **THEN** 伺服器檢查費用與免費召喚後寫入，結果與直接寫入模式的服務方法相同

#### Scenario: 冒充

- **WHEN** 呼叫者傳入別人的 playerId，或對自己不在其中的房間送出動作
- **THEN** 函式回 `permission-denied`，狀態不變

#### Scenario: 未開放的方法

- **WHEN** 呼叫不在白名單的方法（如 `updateGameRoom`、`endGame`），或參數格式錯誤
- **THEN** 函式回 `invalid-argument`，狀態不變

#### Scenario: 不合遊戲規則的動作

- **WHEN** 玩家在結算階段召喚，或不是自己的回合時結束回合
- **THEN** 函式回 `failed-precondition` 並帶服務方法的錯誤訊息，狀態不變

### Requirement: 同時送出的動作

同一房間同時送出的動作 SHALL 依交易逐一套用；被交易內檢查拒絕的動作 SHALL 回傳錯誤，不得卡住不結束。

#### Scenario: 重複結束回合

- **WHEN** 同一位玩家同時送出兩次結束回合
- **THEN** 一次成功、一次被拒，回合只前進一次

#### Scenario: 搶最後一個座位

- **WHEN** 兩人同時加入只剩一個座位的房間
- **THEN** 只有一人加入，另一人收到錯誤
