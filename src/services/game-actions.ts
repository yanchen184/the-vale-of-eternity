/**
 * 經伺服器（Cloud Function `gameAction`）執行的遊戲動作白名單。
 * player：playerId 參數的位置，伺服器要求它等於呼叫者的 uid；null 表示沒有 playerId 參數。
 * room：第一個參數是 gameId，伺服器要求呼叫者已是該房間的玩家。
 * name：玩家名稱參數的位置；大廳帳號呼叫時，伺服器改用 token 內的大廳暱稱。
 * hunterWait：等待獵人棄牌時仍可執行（選牌本身與不影響對局的畫面動作）。
 */
export interface GameActionSpec {
  player: number | null
  room: boolean
  name?: number
  hunterWait?: true
}

const own = { player: 1, room: true } as const
const ownDuringHunterWait = { ...own, hunterWait: true } as const

export const GAME_ACTIONS = {
  createRoom: { player: 0, room: false, name: 1 },
  joinRoom: { player: 1, room: false, name: 2 },
  requestRematch: { player: 1, room: true, name: 2 },
  startGame: own,
  selectCardInHunting: own,
  toggleCardSelection: own,
  confirmCardSelection: own,
  tameCard: own,
  returnCardToHand: own,
  sellCard: own,
  returnCardFromDiscard: own,
  moveCurrentDrawnCardToHand: { ...own, name: 3 },
  sellCurrentDrawnCard: { ...own, name: 3 },
  takeCardFromMarketDiscard: own,
  returnFieldCardToHand: own,
  discardFieldCard: own,
  discardHandCard: own,
  drawCardFromDeck: own,
  passTurn: own,
  processResolutionCard: own,
  resolveHunterDiscard: ownDuringHunterWait,
  finishResolution: own,
  takeCoinFromBank: own,
  returnCoinToBank: own,
  toggleZoneBonus: own,
  changePlayerColor: ownDuringHunterWait,
  selectArtifact: own,
  confirmArtifactSelection: own,
  selectSevenLeagueBootsCard: own,
  confirmSevenLeagueBootsSelection: own,
  moveCardToSanctuary: own,
  moveCardFromSanctuary: own,
  executePiedPiperPipe: own,
  executePhilosopherStone: own,
  useArtifact: own,
  addActionLog: { ...ownDuringHunterWait, name: 2 },
  setScoreModalVisible: ownDuringHunterWait,
  triggerLightningEffect: { player: null, room: true, hunterWait: true },
  clearLightningEffect: { player: null, room: true, hunterWait: true },
  clearScoreGainEffect: { player: null, room: true, hunterWait: true },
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
