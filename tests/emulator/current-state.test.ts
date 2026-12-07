/**
 * 多人服務的現況測試，對應 openspec/specs 的條件編號。
 * 標「缺口」的測試斷言目前的錯誤行為；修好後要連同規格一起改。
 */
import type { GameRoom } from '@/services/multiplayer-game'
import { describe, expect, it, vi } from 'vitest'
import { onValue, ref } from 'firebase/database'
import { adminDatabase } from './firebase'
import { BASE_CARDS } from '@/data/cards/base-cards'
import { multiplayerGameService as service } from '@/services/multiplayer-game'
import { StoneType } from '@/types/cards'
import { arrange, finishHunting, instanceOf, readGame, readPlayer, startRoom } from './helpers'
import { setTestSeed } from './seeded'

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

  it('ROOM-5 第一回合市場是洗好的牌庫最上面幾張，不固定放入伊夫利特 F007', async () => {
    const markets: string[][] = []
    try {
      for (const seed of [1, 2, 3, 4, 5]) {
        const game = await readGame(await startRoom(2, false, seed))
        markets.push(game.marketIds)
      }
    } finally {
      setTestSeed(undefined)
    }
    expect(markets.filter(market => market.some(id => id.startsWith('F007-'))).length).toBeLessThan(markets.length)
    expect(new Set(markets.map(market => [...market].sort().join())).size).toBe(markets.length)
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
    await arrange(gameId, { 'players/p0/stones/SIX': 4 })
    await service.tameCard(gameId, 'p0', first)
    await expect(service.tameCard(gameId, 'p0', second)).rejects.toThrow('場地已滿')
  })

  it('ACT-3 召喚要付卡片費用的石頭；石頭不夠就拒絕且不動任何狀態', async () => {
    const gameId = await startRoom(2)
    await finishHunting(gameId)
    const card = await instanceOf(gameId, 'D002')
    const cost = BASE_CARDS.find(c => c.id === 'D002')!.cost
    expect(cost).toBeGreaterThan(1)
    await arrange(gameId, {
      'players/p0/hand': [card],
      'players/p0/stones/ONE': cost - 1,
      [`cards/${card}/ownerId`]: 'p0',
      [`cards/${card}/acquiredInRound`]: 1,
    })
    await expect(service.tameCard(gameId, 'p0', card)).rejects.toThrow('石頭不足')
    const refused = await readPlayer(gameId, 'p0')
    expect([refused.hand, refused.field, refused.stones.ONE]).toEqual([[card], undefined, cost - 1])

    await arrange(gameId, { 'players/p0/stones/ONE': 1, 'players/p0/stones/SIX': 2 })
    await service.tameCard(gameId, 'p0', card)
    const paid = await readPlayer(gameId, 'p0')
    expect(paid.field).toEqual([card])
    expect(paid.stones).toMatchObject({ ONE: 1, SIX: 1 })
  })

  it('ACT-3b 付款湊不剛好時溢付最少，不找零', async () => {
    const gameId = await startRoom(2)
    await finishHunting(gameId)
    const card = await instanceOf(gameId, 'D002')
    await arrange(gameId, { 'players/p0/hand': [card], 'players/p0/stones/THREE': 1, 'players/p0/stones/SIX': 1 })
    await service.tameCard(gameId, 'p0', card)
    expect(BASE_CARDS.find(c => c.id === 'D002')!.cost).toBe(5)
    expect((await readPlayer(gameId, 'p0')).stones).toMatchObject({ THREE: 1, SIX: 0 })
  })

  it('ACT-4 只有輪到的玩家能在行動階段拿石頭，最多拿到上限 4 顆', async () => {
    const gameId = await startRoom(2)
    await expect(service.takeCoinFromBank(gameId, 'p0', StoneType.SIX)).rejects.toThrow('Not in action')
    await finishHunting(gameId)
    await expect(service.takeCoinFromBank(gameId, 'p1', StoneType.SIX)).rejects.toThrow('Not your turn')
    for (let i = 0; i < 4; i++) await service.takeCoinFromBank(gameId, 'p0', StoneType.SIX)
    await expect(service.takeCoinFromBank(gameId, 'p0', StoneType.ONE)).rejects.toThrow('石頭最多 4 顆')
    expect((await readPlayer(gameId, 'p0')).stones).toMatchObject({ ONE: 0, SIX: 4 })
  })

  it('ACT-5 非自己回合按結束會被拒絕，捕捉的牌不變', async () => {
    const gameId = await startRoom(2)
    await finishHunting(gameId)
    const before = await readPlayer(gameId, 'p1')
    expect(before.currentDrawnCards?.length ?? 0).toBeGreaterThan(0)
    await expect(service.passTurn(gameId, 'p1')).rejects.toThrow('Not your turn')
    const after = await readPlayer(gameId, 'p1')
    expect(after.currentDrawnCards).toEqual(before.currentDrawnCards)
    expect(after.hand).toEqual(before.hand)
  })

  it('ACT-6 玩家不能自行改分或翻面：服務沒有這兩個方法，分數不變', async () => {
    const gameId = await startRoom(2)
    expect('togglePlayerFlip' in service).toBe(false)
    expect('adjustPlayerScore' in service).toBe(false)
    expect((await readPlayer(gameId, 'p1')).score).toBe(2)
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

  it('RES-2 有玩家場上沒牌時，其他人的結算效果照常列出', async () => {
    const gameId = await startRoom(2)
    await finishHunting(gameId)
    const card = await instanceOf(gameId, 'F006')
    await arrange(gameId, { 'players/p0/field': [card] })
    await service.passTurn(gameId, 'p0')
    await service.passTurn(gameId, 'p1')
    const game = await readGame(gameId)
    expect(game.status).toBe('RESOLUTION')
    expect(game.resolutionState?.pendingCards?.p0).toEqual([card])
    await service.processResolutionCard(gameId, 'p0', card, true)
    await service.finishResolution(gameId, 'p0')
    await service.finishResolution(gameId, 'p1')
    expect((await readGame(gameId)).status).toBe('HUNTING')
  })

  it('RES-3 手牌為空時發動小惡魔 F002，牌回到手牌並能結束結算', async () => {
    const { gameId, card } = await reachResolution('F002', 'E001')
    await service.processResolutionCard(gameId, 'p0', card, true)
    const player = await readPlayer(gameId, 'p0')
    expect([player.hand, player.field ?? []]).toEqual([[card], []])
    await service.finishResolution(gameId, 'p0')
  })

  it('RES-4 結算時按「回合結束」（passTurn）也要先處理完待處理的牌', async () => {
    const { gameId, card } = await reachResolution('F006', 'E001')
    expect((await readGame(gameId)).resolutionState?.pendingCards?.p0).toEqual([card])
    await expect(service.passTurn(gameId, 'p0')).rejects.toThrow('待處理')
    const blocked = await readGame(gameId)
    expect([blocked.status, blocked.currentRound, blocked.passedPlayerIds ?? []]).toEqual(['RESOLUTION', 1, []])

    await service.processResolutionCard(gameId, 'p0', card, true)
    await service.passTurn(gameId, 'p0')
    await service.passTurn(gameId, 'p1')
    const game = await readGame(gameId)
    expect([game.status, game.currentRound]).toEqual(['HUNTING', 2])
  })

  it('RES-5 用「回合結束」或「結束結算」進下一回合，市場都補到人數×2 張', async () => {
    for (const advance of ['passTurn', 'finishResolution'] as const) {
      const gameId = await startRoom(4)
      await arrange(gameId, { status: 'RESOLUTION', passedPlayerIds: null, currentPlayerIndex: 0 })
      for (const id of ['p0', 'p1', 'p2', 'p3']) await service[advance](gameId, id)
      expect((await readGame(gameId)).marketIds).toHaveLength(8)
      await finishHunting(gameId)
      const game = await readGame(gameId)
      expect([advance, game.status, game.deckIds.length]).toEqual([advance, 'ACTION', 54])
    }
  })

  it('RES-6 進結算的同一筆寫入就列好待處理的牌並重設效果發動標記，不會有「已進結算但沒有待處理牌」的空窗', async () => {
    const gameId = await startRoom(2)
    await finishHunting(gameId)
    const card = await instanceOf(gameId, 'F006')
    await arrange(gameId, { 'players/p0/field': [card], [`cards/${card}/hasActivatedEffect`]: true })
    const seen: unknown[] = []
    const unsubscribe = onValue(ref(adminDatabase, `games/${gameId}`), snapshot => {
      const game = snapshot.val() as (GameRoom & { cards?: Record<string, { hasActivatedEffect?: boolean }> }) | null
      if (game?.status === 'RESOLUTION') seen.push([game.resolutionState?.pendingCards?.p0, game.cards?.[card]?.hasActivatedEffect])
    })
    await service.passTurn(gameId, 'p0')
    await service.passTurn(gameId, 'p1')
    await vi.waitFor(() => expect(seen.length).toBeGreaterThan(0))
    unsubscribe()
    expect(new Set(seen.map(s => JSON.stringify(s)))).toEqual(new Set([JSON.stringify([[card], false])]))
    await expect(service.finishResolution(gameId, 'p0')).rejects.toThrow('待處理')
  })

  it('ROUND-1 全員結束後進下一回合，先手往下一位', async () => {
    const { gameId } = await reachResolution('E001', 'E006')
    await service.finishResolution(gameId, 'p0')
    await service.finishResolution(gameId, 'p1')
    const game = await readGame(gameId)
    expect([game.status, game.currentRound, game.huntingPhase?.startingPlayerIndex]).toEqual(['HUNTING', 2, 1])
  })

  it.each([
    ['finishResolution', 10, 5, 'ENDED', 10],
    ['passTurn', 10, 5, 'ENDED', 10],
    ['finishResolution', 4, 60, 'ENDED', 4],
    ['passTurn', 4, 60, 'ENDED', 4],
    ['finishResolution', 9, 59, 'HUNTING', 10],
  ] as const)('ROUND-2 %s：第 %i 回合、最高 %i 分 → %s', async (advance, round, score, status, endRound) => {
    const { gameId } = await reachResolution('E001', 'E006')
    await arrange(gameId, { currentRound: round, 'players/p0/score': score, 'players/p1/score': 2 })
    await service[advance](gameId, 'p0')
    await service[advance](gameId, 'p1')
    const game = await readGame(gameId)
    expect([game.status, game.currentRound]).toEqual([status, endRound])
    if (status === 'ENDED') expect(game.endedAt).toEqual(expect.any(Number))
  })

  it('ROUND-2b 擴充模式 80 分才結束', async () => {
    const gameId = await startRoom(2, true)
    await arrange(gameId, { status: 'RESOLUTION', passedPlayerIds: null, currentPlayerIndex: 0, currentRound: 3, 'players/p0/score': 79 })
    for (const id of ['p0', 'p1']) await service.finishResolution(gameId, id)
    expect((await readGame(gameId)).status).toBe('HUNTING')
    await arrange(gameId, { status: 'RESOLUTION', passedPlayerIds: null, currentPlayerIndex: 0, 'players/p0/score': 80 })
    for (const id of ['p0', 'p1']) await service.finishResolution(gameId, id)
    expect((await readGame(gameId)).status).toBe('ENDED')
  })

  it('ROUND-3 牌庫不夠時把棄牌堆洗回牌庫，市場仍補到 8 張', async () => {
    const gameId = await startRoom(4)
    const game = await readGame(gameId)
    const deck = game.deckIds
    await arrange(gameId, {
      status: 'RESOLUTION', passedPlayerIds: null, currentPlayerIndex: 0,
      deckIds: deck.slice(0, 3), discardIds: deck.slice(3, 13),
      ...Object.fromEntries(deck.slice(3, 13).map(id => [`cards/${id}/location`, 'DISCARD'])),
    })
    for (const id of ['p0', 'p1', 'p2', 'p3']) await service.finishResolution(gameId, id)
    const next = (await readGame(gameId)) as GameRoom & { cards: Record<string, { location: string }> }
    expect(next.marketIds).toHaveLength(8)
    expect(next.marketIds.slice(0, 3)).toEqual(deck.slice(0, 3))
    expect(next.deckIds).toHaveLength(5)
    expect(next.discardIds ?? []).toEqual([])
    expect(next.marketIds.every(id => next.cards[id].location === 'MARKET')).toBe(true)
    expect(next.deckIds.every(id => next.cards[id].location === 'DECK')).toBe(true)
  })

  it('ROUND-4 牌庫與棄牌堆都不夠時，選完剩下的牌就結束選牌', async () => {
    const gameId = await startRoom(4)
    const { deckIds } = await readGame(gameId)
    await arrange(gameId, { status: 'RESOLUTION', passedPlayerIds: null, currentPlayerIndex: 0, deckIds: deckIds.slice(0, 6), discardIds: null })
    for (const id of ['p0', 'p1', 'p2', 'p3']) await service.finishResolution(gameId, id)
    expect((await readGame(gameId)).marketIds).toHaveLength(6)
    expect(await finishHunting(gameId)).toEqual(['p1×1', 'p2×1', 'p3×1', 'p0×2', 'p3×1'])
    const game = await readGame(gameId)
    expect([game.status, game.currentRound, game.marketIds ?? []]).toEqual(['ACTION', 2, []])
  })

  it('ROUND-4b 牌庫與棄牌堆都空時，直接進行動階段', async () => {
    const gameId = await startRoom(4)
    await arrange(gameId, { status: 'RESOLUTION', passedPlayerIds: null, currentPlayerIndex: 0, deckIds: null, discardIds: null })
    for (const id of ['p0', 'p1', 'p2', 'p3']) await service.finishResolution(gameId, id)
    const game = await readGame(gameId)
    expect([game.status, game.currentRound, game.currentPlayerIndex]).toEqual(['ACTION', 2, 1])
  })

})

describe('計分', () => {
  it('SCORE-1 最終分數就是計分軌分數，計算時不改寫它', async () => {
    const { gameId } = await reachResolution('E001', 'E003')
    await arrange(gameId, { 'players/p0/score': 70, 'players/p1/score': 64, 'players/p0/stones/ONE': 3 })
    const standings = await service.calculateFinalScores(gameId)
    expect(standings.map(s => [s.playerId, s.score, s.rank])).toEqual([['p0', 70, 1], ['p1', 64, 2]])
    expect((await readPlayer(gameId, 'p0')).score).toBe(70)
  })

  it('SCORE-2 場上沒牌也能計分；同分時場上數量多者勝，再相同則並列', async () => {
    const gameId = await startRoom(3)
    const [a, b] = [await instanceOf(gameId, 'E001'), await instanceOf(gameId, 'E003')]
    await arrange(gameId, {
      'players/p0/score': 50,
      'players/p1/score': 50,
      'players/p1/field': [a, b],
      'players/p2/score': 50,
    })
    const standings = await service.calculateFinalScores(gameId)
    expect(standings.map(s => [s.playerId, s.summonedCount, s.rank])).toEqual([
      ['p1', 2, 1],
      ['p0', 0, 2],
      ['p2', 0, 2],
    ])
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
