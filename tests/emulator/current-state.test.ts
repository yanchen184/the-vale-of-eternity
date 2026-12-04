/**
 * 多人服務的現況測試，對應 openspec/specs 的條件編號。
 * 標「缺口」的測試斷言目前的錯誤行為；修好後要連同規格一起改。
 */
import { describe, expect, it } from 'vitest'
import { BASE_CARDS } from '@/data/cards/base-cards'
import { multiplayerGameService as service } from '@/services/multiplayer-game'
import { StoneType } from '@/types/cards'
import { arrange, finishHunting, instanceOf, readGame, readPlayer, startRoom } from './helpers'

describe('房間與開局', () => {
  it.each([2, 3, 4])('ROOM-1 %i 人開局：市場為人數×2、起始分數依座位 1 起跳', async count => {
    const game = await readGame(await startRoom(count))
    expect(game.marketIds).toHaveLength(count * 2)
    expect(game.deckIds).toHaveLength(70 - count * 2)
    for (let seat = 0; seat < count; seat++) {
      expect((await readPlayer(game.gameId, `p${seat}`)).score).toBe(seat + 1)
    }
  })

  it('ROOM-2 滿房與已開始的房間拒絕加入', async () => {
    const full = await service.createRoom('p0', 'P0', 2)
    await service.joinRoom(full.roomCode, 'p1', 'P1')
    await expect(service.joinRoom(full.roomCode, 'p2', 'P2')).rejects.toThrow()
    const open = await service.createRoom('p0', 'P0', 3)
    await service.joinRoom(open.roomCode, 'p1', 'P1')
    await service.startGame(open.gameId, 'p0')
    await expect(service.joinRoom(open.roomCode, 'p2', 'P2')).rejects.toThrow()
  })

  it('ROOM-3 只有房主能開始', async () => {
    const { gameId, roomCode } = await service.createRoom('p0', 'P0', 2)
    await service.joinRoom(roomCode, 'p1', 'P1')
    await expect(service.startGame(gameId, 'p1')).rejects.toThrow()
  })

  it('ROOM-4 單人房一個人就能開始，沒有電腦對手', async () => {
    const game = await readGame(await startRoom(1))
    expect(game.status).toBe('HUNTING')
    expect(game.playerIds).toEqual(['p0'])
  })

  it('ROOM-5 缺口：第一回合市場一定有伊夫利特 F007', async () => {
    for (let run = 0; run < 5; run++) {
      const game = await readGame(await startRoom(2))
      expect(game.marketIds.some(id => id.startsWith('F007-'))).toBe(true)
    }
  })

  it('ROOM-6 缺口：擴充模式仍是 70 張基本牌', async () => {
    const game = await readGame(await startRoom(3, true))
    expect(game.deckIds.length + game.marketIds.length).toBe(70)
  })
})

describe('選牌', () => {
  it.each([
    [2, ['p0×1', 'p1×2', 'p0×1']],
    [3, ['p0×1', 'p1×1', 'p2×2', 'p1×1', 'p0×1']],
    [4, ['p0×1', 'p1×1', 'p2×1', 'p3×2', 'p2×1', 'p1×1', 'p0×1']],
  ])('DRAFT-1 %i 人蛇形選牌，每人兩張', async (count, order) => {
    const gameId = await startRoom(count)
    expect(await finishHunting(gameId)).toEqual(order)
    for (let seat = 0; seat < count; seat++) {
      expect((await readPlayer(gameId, `p${seat}`)).currentDrawnCards).toHaveLength(2)
    }
    expect((await readGame(gameId)).status).toBe('ACTION')
  })

  it('DRAFT-2 不是自己的輪次不能選牌', async () => {
    const gameId = await startRoom(2)
    const { marketIds } = await readGame(gameId)
    await expect(service.toggleCardSelection(gameId, 'p1', marketIds[0])).rejects.toThrow('Not your turn')
  })
})

describe('行動', () => {
  it.each([
    ['F001', { ONE: 3, THREE: 0, SIX: 0 }],
    ['W001', { ONE: 0, THREE: 1, SIX: 0 }],
    ['E001', { ONE: 4, THREE: 0, SIX: 0 }],
    ['A001', { ONE: 1, THREE: 1, SIX: 0 }],
    ['D001', { ONE: 0, THREE: 0, SIX: 1 }],
  ])('ACT-1 賣出 %s 取得該家族的石頭', async (cardId, stones) => {
    const gameId = await startRoom(2)
    await finishHunting(gameId)
    const card = await instanceOf(gameId, cardId)
    await arrange(gameId, { 'players/p0/currentDrawnCards': [card], [`cards/${card}/ownerId`]: 'p0', [`cards/${card}/acquiredInRound`]: 1 })
    await service.sellCurrentDrawnCard(gameId, 'p0', card)
    expect((await readPlayer(gameId, 'p0')).stones).toMatchObject(stones)
  })

  it('ACT-2 場上數量以回合數為上限', async () => {
    const gameId = await startRoom(2)
    await finishHunting(gameId)
    const [first, second] = (await readPlayer(gameId, 'p0')).currentDrawnCards!
    await service.moveCurrentDrawnCardToHand(gameId, 'p0', first)
    await service.moveCurrentDrawnCardToHand(gameId, 'p0', second)
    await service.tameCard(gameId, 'p0', first)
    await expect(service.tameCard(gameId, 'p0', second)).rejects.toThrow('場地已滿')
  })

  it('ACT-3 缺口：沒有石頭也能召喚有費用的牌', async () => {
    const gameId = await startRoom(2)
    await finishHunting(gameId)
    const card = await instanceOf(gameId, 'D002')
    await arrange(gameId, { 'players/p0/hand': [card], [`cards/${card}/ownerId`]: 'p0', [`cards/${card}/acquiredInRound`]: 1 })
    expect(BASE_CARDS.find(c => c.id === 'D002')!.cost).toBeGreaterThan(0)
    await service.tameCard(gameId, 'p0', card)
    expect((await readPlayer(gameId, 'p0')).field).toEqual([card])
  })

  it('ACT-4 缺口：任何人隨時能拿石頭，且可超過 4 顆', async () => {
    const gameId = await startRoom(2)
    for (let i = 0; i < 5; i++) await service.takeCoinFromBank(gameId, 'p1', StoneType.SIX)
    expect((await readPlayer(gameId, 'p1')).stones.SIX).toBe(5)
  })

  it('ACT-5 缺口：非自己回合按結束會被拒絕，但捕捉的牌已經不見', async () => {
    const gameId = await startRoom(2)
    await finishHunting(gameId)
    await expect(service.passTurn(gameId, 'p1')).rejects.toThrow('Not your turn')
    const player = await readPlayer(gameId, 'p1')
    expect(player.currentDrawnCards).toBeUndefined()
    expect(player.hand).toBeUndefined()
  })

  it('ACT-6 缺口：翻面改了分數後才丟出寫入錯誤', async () => {
    const gameId = await startRoom(2)
    await expect(service.togglePlayerFlip(gameId, 'p1')).rejects.toThrow('undefined')
    expect((await readPlayer(gameId, 'p1')).score).toBe(62)
  })
})

describe('牌效果', () => {
  it('CARD-1 70 張牌中只有 14 張有標為已實作的效果', () => {
    const implemented = BASE_CARDS.filter(card => card.effects.some(e => e.isImplemented === true))
    expect(BASE_CARDS).toHaveLength(70)
    expect(implemented.map(card => card.id).sort()).toEqual([
      'A012', 'F002', 'F003', 'F004', 'F005', 'F006', 'F007', 'F008', 'F009', 'F010', 'F015', 'W003', 'W008', 'W015',
    ])
  })
})

/** 兩人都有場上牌，走到結算階段。 */
async function reachResolution(p0Card: string, p1Card: string): Promise<{ gameId: string; card: string }> {
  const gameId = await startRoom(2)
  await finishHunting(gameId)
  const card = await instanceOf(gameId, p0Card)
  const other = await instanceOf(gameId, p1Card)
  await arrange(gameId, { 'players/p0/field': [card], 'players/p1/field': [other] })
  await service.passTurn(gameId, 'p0')
  await service.passTurn(gameId, 'p1')
  return { gameId, card }
}

describe('結算與回合', () => {
  it('RES-1 場上都有牌時，列出已實作的結算牌；未處理完不能結束', async () => {
    const { gameId, card } = await reachResolution('F006', 'E001')
    expect((await readGame(gameId)).resolutionState?.pendingCards?.p0).toEqual([card])
    await expect(service.finishResolution(gameId, 'p0')).rejects.toThrow('待處理')
    await service.processResolutionCard(gameId, 'p0', card, true)
    await service.finishResolution(gameId, 'p0')
  })

  it('RES-2 缺口：任一玩家場上沒牌，所有人的結算效果都不會列出', async () => {
    const gameId = await startRoom(2)
    await finishHunting(gameId)
    await arrange(gameId, { 'players/p0/field': [await instanceOf(gameId, 'F006')] })
    await service.passTurn(gameId, 'p0')
    await expect(service.passTurn(gameId, 'p1')).rejects.toThrow('not iterable')
    const game = await readGame(gameId)
    expect(game.status).toBe('RESOLUTION')
    expect(game.resolutionState).toBeUndefined()
    await service.finishResolution(gameId, 'p0')
  })

  it('RES-3 缺口：場上有小惡魔 F002 且手牌為空時，無法結束結算', async () => {
    const { gameId, card } = await reachResolution('F002', 'E001')
    await expect(service.processResolutionCard(gameId, 'p0', card, true)).rejects.toThrow()
    await service.processResolutionCard(gameId, 'p0', card, false)
    await expect(service.finishResolution(gameId, 'p0')).rejects.toThrow('待處理')
  })

  it('RES-4 缺口：結算時按「回合結束」（passTurn）可略過待處理的牌直接進下一回合', async () => {
    const { gameId, card } = await reachResolution('F006', 'E001')
    expect((await readGame(gameId)).resolutionState?.pendingCards?.p0).toEqual([card])
    await service.passTurn(gameId, 'p0')
    await service.passTurn(gameId, 'p1')
    const game = await readGame(gameId)
    expect([game.status, game.currentRound]).toEqual(['HUNTING', 2])
  })

  it('RES-5 缺口：4 人局用「回合結束」結束結算，下回合先翻 6 張，第二輪選牌前才補到 8 張', async () => {
    const gameId = await startRoom(4)
    await arrange(gameId, { status: 'RESOLUTION', passedPlayerIds: null, currentPlayerIndex: 0 })
    for (const id of ['p0', 'p1', 'p2', 'p3']) await service.passTurn(gameId, id)
    expect((await readGame(gameId)).marketIds).toHaveLength(6)
    await finishHunting(gameId)
    const game = await readGame(gameId)
    expect([game.status, game.deckIds.length]).toEqual(['ACTION', 54])
  })

  it('ROUND-1 全員結束後進下一回合，先手往下一位', async () => {
    const { gameId } = await reachResolution('E001', 'E003')
    await service.finishResolution(gameId, 'p0')
    await service.finishResolution(gameId, 'p1')
    const game = await readGame(gameId)
    expect([game.status, game.currentRound, game.huntingPhase?.startingPlayerIndex]).toEqual(['HUNTING', 2, 1])
  })

  it('ROUND-2 缺口：第 10 回合且超過 60 分仍會進第 11 回合', async () => {
    const { gameId } = await reachResolution('E001', 'E003')
    await arrange(gameId, { currentRound: 10, 'players/p0/score': 99 })
    await service.finishResolution(gameId, 'p0')
    await service.finishResolution(gameId, 'p1')
    const game = await readGame(gameId)
    expect([game.status, game.currentRound]).toEqual(['HUNTING', 11])
  })

  it('ROUND-3 缺口：4 人局第 9 回合市場只剩 6 張，第 10 回合沒有牌', async () => {
    const gameId = await startRoom(4)
    const sizes: number[] = [(await readGame(gameId)).marketIds.length]
    for (let round = 1; round < 10; round++) {
      await arrange(gameId, { status: 'RESOLUTION', passedPlayerIds: null, currentPlayerIndex: 0 })
      for (const id of ['p0', 'p1', 'p2', 'p3']) await service.finishResolution(gameId, id)
      sizes.push((await readGame(gameId)).marketIds?.length ?? 0)
    }
    expect(sizes).toEqual([8, 8, 8, 8, 8, 8, 8, 8, 6, 0])
  })

  it('ROUND-4 缺口：4 人局第 9 回合牌不夠選，選牌卡住', async () => {
    const gameId = await startRoom(4)
    for (let round = 1; round < 9; round++) {
      await arrange(gameId, { status: 'RESOLUTION', passedPlayerIds: null, currentPlayerIndex: 0 })
      for (const id of ['p0', 'p1', 'p2', 'p3']) await service.finishResolution(gameId, id)
    }
    await expect(finishHunting(gameId)).rejects.toThrow('Card not in market')
    const game = await readGame(gameId)
    expect([game.status, game.currentRound, game.deckIds]).toEqual(['HUNTING', 9, undefined])
  })
})

describe('計分', () => {
  it('SCORE-1 缺口：最終分數不含計分軌分數，並覆蓋它', async () => {
    const { gameId, card } = await reachResolution('E001', 'E003')
    await arrange(gameId, { 'players/p0/score': 70, 'players/p0/stones/ONE': 3 })
    const [result] = await service.calculateFinalScores(gameId)
    const base = BASE_CARDS.find(c => card.startsWith(c.id))!.baseScore
    expect(result.totalScore).toBe(base + 3)
    expect((await readPlayer(gameId, 'p0')).score).toBe(base + 3)
  })

  it('SCORE-2 缺口：有人場上沒牌時，最終計分失敗', async () => {
    const gameId = await startRoom(2)
    await expect(service.calculateFinalScores(gameId)).rejects.toThrow('length')
  })
})

describe('神器', () => {
  it('ART-1 依先手順序選擇，全員確認後才標為完成', async () => {
    const gameId = await startRoom(2, true)
    await arrange(gameId, { availableArtifacts: ['incense_burner', 'monkey_king_staff'] })
    await expect(service.selectArtifact(gameId, 'p1', 'incense_burner', 1)).rejects.toThrow('Not your turn')
    for (const [player, artifact] of [['p0', 'incense_burner'], ['p1', 'monkey_king_staff']]) {
      await service.selectArtifact(gameId, player, artifact, 1)
      await service.confirmArtifactSelection(gameId, player, 1)
    }
    expect((await readGame(gameId)).artifactSelectionPhase?.isComplete).toBe(true)
  })

  it('ART-2 不可連續兩回合選同一個神器', async () => {
    const gameId = await startRoom(2, true)
    await arrange(gameId, {
      availableArtifacts: ['incense_burner'],
      currentRound: 2,
      artifactSelections: { p0: { 1: 'incense_burner' } },
    })
    await expect(service.selectArtifact(gameId, 'p0', 'incense_burner', 2)).rejects.toThrow('previous round')
  })

  it('ART-3 缺口：服務允許在選神器前先選牌', async () => {
    const gameId = await startRoom(2, true)
    const { marketIds } = await readGame(gameId)
    await service.toggleCardSelection(gameId, 'p0', marketIds[0])
    await service.confirmCardSelection(gameId, 'p0')
    expect((await readGame(gameId)).artifactSelectionPhase?.isComplete).toBe(false)
  })

  it('ART-4 缺口：庇護所沒有牌時選賢者之石，選擇流程無法往下', async () => {
    const gameId = await startRoom(2, true)
    await arrange(gameId, { availableArtifacts: ['philosopher_stone'] })
    await service.selectArtifact(gameId, 'p0', 'philosopher_stone', 1)
    await service.confirmArtifactSelection(gameId, 'p0', 1)
    await expect(service.executePhilosopherStone(gameId, 'p0')).rejects.toThrow('at least one action')
    expect((await readGame(gameId)).currentPlayerIndex).toBe(0)
  })
})
