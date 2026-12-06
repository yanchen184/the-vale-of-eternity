/**
 * 經伺服器（Cloud Function `gameAction`）執行的遊戲動作白名單。
 * player：playerId 參數的位置，伺服器要求它等於呼叫者的 uid；null 表示沒有 playerId 參數。
 * room：第一個參數是 gameId，伺服器要求呼叫者已是該房間的玩家。
 */
export interface GameActionSpec {
  player: number | null
  room: boolean
}

const own = { player: 1, room: true } as const

export const GAME_ACTIONS = {
  createRoom: { player: 0, room: false },
  joinRoom: { player: 1, room: false },
  startGame: own,
  selectCardInHunting: own,
  toggleCardSelection: own,
  confirmCardSelection: own,
  tameCard: own,
  returnCardToHand: own,
  sellCard: own,
  returnCardFromDiscard: own,
  moveCurrentDrawnCardToHand: own,
  sellCurrentDrawnCard: own,
  takeCardFromMarketDiscard: own,
  returnFieldCardToHand: own,
  discardFieldCard: own,
  discardHandCard: own,
  drawCardFromDeck: own,
  passTurn: own,
  processResolutionCard: own,
  finishResolution: own,
  adjustPlayerScore: own,
  takeCoinFromBank: own,
  returnCoinToBank: own,
  togglePlayerFlip: own,
  toggleZoneBonus: own,
  changePlayerColor: own,
  selectArtifact: own,
  confirmArtifactSelection: own,
  selectSevenLeagueBootsCard: own,
  confirmSevenLeagueBootsSelection: own,
  moveCardToSanctuary: own,
  moveCardFromSanctuary: own,
  executePiedPiperPipe: own,
  executePhilosopherStone: own,
  useArtifact: own,
  addActionLog: own,
  setScoreModalVisible: own,
  triggerLightningEffect: { player: null, room: true },
  clearLightningEffect: { player: null, room: true },
  clearScoreGainEffect: { player: null, room: true },
} as const satisfies Record<string, GameActionSpec>

export type GameActionName = keyof typeof GAME_ACTIONS

export function isGameAction(name: unknown): name is GameActionName {
  return typeof name === 'string' && Object.prototype.hasOwnProperty.call(GAME_ACTIONS, name)
}

export interface GameActionRequest {
  method: GameActionName
  args: unknown[]
}

/** 送出一個遊戲動作，回傳服務方法的回傳值。 */
export type GameActionCaller = (request: GameActionRequest) => Promise<unknown>

/**
 * 把白名單內的方法改由 call 送出，其餘（訂閱、讀取）仍用 local。
 * 型別與 local 相同，呼叫端不用改。
 */
export function createRemoteGameService<T extends object>(local: T, call: GameActionCaller): T {
  return new Proxy(local, {
    get(target, name, receiver) {
      if (isGameAction(name)) {
        return (...args: unknown[]) => call({ method: name, args })
      }
      const value = Reflect.get(target, name, receiver)
      return typeof value === 'function' ? value.bind(target) : value
    },
  })
}
