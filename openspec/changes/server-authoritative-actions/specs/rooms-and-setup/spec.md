## ADDED Requirements

### Requirement: 伺服器權威模式

啟用伺服器權威模式時，用戶端 SHALL 只能透過 `gameAction` 函式改變房間；資料庫規則 SHALL 拒絕用戶端直接寫入 `games/` 與 `roomCodes/`。函式 SHALL 只接受白名單內的方法，且參數中的 playerId 必須等於呼叫者的 uid。

#### Scenario: 直接寫入被拒

- **WHEN** 成員以用戶端直接修改自己的分數或石頭
- **THEN** 資料庫拒絕寫入，狀態不變

#### Scenario: 經函式召喚

- **WHEN** 輪到的玩家經 `gameAction` 召喚手牌
- **THEN** 伺服器檢查費用與免費召喚後寫入，結果與目前服務方法相同

#### Scenario: 冒充或未開放的方法

- **WHEN** 呼叫者傳入別人的 playerId，或呼叫不在白名單的方法（如 `updateGameRoom`）
- **THEN** 函式回 permission-denied，狀態不變