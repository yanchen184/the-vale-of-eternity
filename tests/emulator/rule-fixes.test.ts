/**
 * 降費、撤銷召喚退款、石頭上限的回歸測試，對應 openspec/specs 的條件編號。
 */
import { describe, expect, it } from 'vitest'
import { multiplayerGameService as service } from '@/services/multiplayer-game'
import { StoneType } from '@/types/cards'
import { arrange, finishHunting, instanceOf, readGame, readPlayer, startRoom } from './helpers'

/** p0 行動中、回合 3，場上放 fieldIds，手牌放 handCardId，石頭照 stones。 */
async function arrangeSummon(fieldCardIds: string[], handCardId: string, stones: Record<string, number>, players = 2) {
  const gameId = await startRoom(players)
  await finishHunting(gameId)
  const field = await Promise.all(fieldCardIds.map(id => instanceOf(gameId, id)))
  const card = await instanceOf(gameId, handCardId)
  await arrange(gameId, {
    currentRound: 3,
    'players/p0/field': field,
    'players/p0/hand': [card],
    'players/p0/stones': { ONE: 0, THREE: 0, SIX: 0, ...stones },
    [`cards/${card}/ownerId`]: 'p0',
    [`cards/${card}/acquiredInRound`]: 3,
    ...Object.fromEntries(field.map(id => [`cards/${id}/ownerId`, 'p0'])),
  })
  return { gameId, card }
}

describe('降費', () => {
  it.each([
    ['COST-1 飛馬 A002 讓所有牌 -1：D002 費用 5 → 4', ['A002'], 'D002', { ONE: 4 }, { ONE: 0 }],
    ['COST-2 駿鷹 A006 只讓風屬性 -2：D002 仍要 5', ['A006'], 'D002', { ONE: 3, SIX: 1 }, { ONE: 3, SIX: 0 }],
    ['COST-3 駿鷹 A006 讓風屬性 A001 費用 3 → 1', ['A006'], 'A001', { ONE: 1 }, { ONE: 0 }],
    ['COST-4 飛馬與駿鷹疊加，A001 費用 3 → 0', ['A002', 'A006'], 'A001', { ONE: 1 }, { ONE: 1 }],
  ])('%s', async (_name, field, handCard, stones, after) => {
    const { gameId, card } = await arrangeSummon(field as string[], handCard as string, stones)
    await service.tameCard(gameId, 'p0', card)
    const player = await readPlayer(gameId, 'p0')
    expect(player.field).toContain(card)
    expect(player.stones).toMatchObject(after)
  })

  it.each([
    ['COST-5 貝爾芬格 DLC_F006 在場時火屬性固定付 1：0 費的赫斯提亞 F001 也付 1', 'F001', { ONE: 1 }, { ONE: 0 }],
    ['COST-6 貝爾芬格與飛馬同在場，伊夫利特 F007 仍付 1，不再 -1', 'F007', { ONE: 2 }, { ONE: 1 }],
    ['COST-7 貝爾芬格不影響非火屬性：D002 費用 5，飛馬 -1 → 4', 'D002', { ONE: 4 }, { ONE: 0 }],
  ])('%s', async (_name, handCard, stones, after) => {
    const { gameId, card } = await arrangeSummon(['A001', 'A002'], handCard, stones)
    await arrange(gameId, { [`cards/${await instanceOf(gameId, 'A001')}/cardId`]: 'DLC_F006' })
    await service.tameCard(gameId, 'p0', card)
    const player = await readPlayer(gameId, 'p0')
    expect(player.field).toContain(card)
    expect(player.stones).toMatchObject(after)
  })
})

describe('撤銷召喚', () => {
  it('UNDO-1 同回合把剛召喚的牌收回手牌，退還付出的石頭', async () => {
    const { gameId, card } = await arrangeSummon([], 'W014', { THREE: 1, SIX: 1 })
    await service.tameCard(gameId, 'p0', card)
    expect((await readPlayer(gameId, 'p0')).stones).toMatchObject({ THREE: 1, SIX: 0 })

    await service.returnCardToHand(gameId, 'p0', card)
    const player = await readPlayer(gameId, 'p0')
    expect(player.hand).toContain(card)
    expect(player.field ?? []).not.toContain(card)
    expect(player.stones).toMatchObject({ THREE: 1, SIX: 1 })
    const { cards } = (await readGame(gameId)) as unknown as { cards: Record<string, { summonPayment?: unknown }> }
    expect(cards[card].summonPayment).toBeUndefined()
  })

  it('UNDO-2 前幾回合召喚的牌不能收回手牌', async () => {
    const { gameId, card } = await arrangeSummon([], 'W014', { SIX: 1 })
    await service.tameCard(gameId, 'p0', card)
    await arrange(gameId, { currentRound: 4 })
    await expect(service.returnCardToHand(gameId, 'p0', card)).rejects.toThrow('只能撤銷本回合召喚的牌')
    const player = await readPlayer(gameId, 'p0')
    expect(player.field).toContain(card)
    expect(player.stones).toMatchObject({ SIX: 0 })
  })

  it('UNDO-3 已結算即時效果的牌不能收回，分數與石頭不變', async () => {
    const { gameId, card } = await arrangeSummon([], 'D002', { SIX: 1 })
    const startScore = (await readPlayer(gameId, 'p0')).score
    await service.tameCard(gameId, 'p0', card)
    expect((await readPlayer(gameId, 'p0')).score).toBe(startScore + 5)

    await expect(service.returnCardToHand(gameId, 'p0', card)).rejects.toThrow('已結算召喚效果的牌不能撤銷')
    const player = await readPlayer(gameId, 'p0')
    expect(player.field).toContain(card)
    expect(player.score).toBe(startScore + 5)
    expect(player.stones).toMatchObject({ SIX: 0 })
  })

  it('EFF-1 永恆龍 D010 由伺服器自動計分：場上水、火、龍 3 個家族得 12 分', async () => {
    const { gameId, card } = await arrangeSummon(['W002', 'F001'], 'D010', { SIX: 2 })
    const startScore = (await readPlayer(gameId, 'p0')).score
    await service.tameCard(gameId, 'p0', card)
    const player = await readPlayer(gameId, 'p0')
    expect(player.score).toBe(startScore + 12)
    expect(player.stones).toMatchObject({ ONE: 0, THREE: 0, SIX: 0 })
  })
})

/** arrangeSummon 之後，再把 extraCardIds 加進 p0 手牌，回傳全部手牌的 instanceId（依參數順序）。 */
async function withHand(gameId: string, card: string, extraCardIds: string[]) {
  const extras = await Promise.all(extraCardIds.map(id => instanceOf(gameId, id)))
  await arrange(gameId, {
    'players/p0/hand': [card, ...extras],
    ...Object.fromEntries(extras.map(id => [`cards/${id}/ownerId`, 'p0'])),
  })
  return extras
}

interface CardRow {
  location?: string
  summonPayment?: { stones?: Record<string, number> }
}

async function readCards(gameId: string) {
  const game = (await readGame(gameId)) as unknown as { cards: Record<string, CardRow>; discardIds?: string[] }
  return { cards: game.cards, discardIds: game.discardIds ?? [] }
}

describe('免費召喚', () => {
  it('FREE-1 龍蛋 D001：付龍蛋費用 3，棄掉龍蛋，免費召喚手牌的龍卡 D002', async () => {
    const { gameId, card: egg } = await arrangeSummon([], 'D001', { ONE: 3 })
    const [dragon, fire] = await withHand(gameId, egg, ['D002', 'F001'])

    await service.tameCard(gameId, 'p0', egg, { targetId: dragon })

    const player = await readPlayer(gameId, 'p0')
    expect(player.field).toEqual([dragon])
    expect(player.hand).toEqual([fire])
    expect(player.stones).toMatchObject({ ONE: 0, THREE: 0, SIX: 0 })
    const { cards, discardIds } = await readCards(gameId)
    expect(discardIds).toContain(egg)
    expect([cards[egg].location, cards[dragon].location]).toEqual(['DISCARD', 'FIELD'])
  })

  it('FREE-1b 選擇帶值為 undefined 的欄位（經 gameAction 會編碼成 null）仍可召喚', async () => {
    const { gameId, card: egg } = await arrangeSummon([], 'D001', { ONE: 3 })
    const [dragon] = await withHand(gameId, egg, ['D002'])

    await service.tameCard(gameId, 'p0', egg, { targetId: dragon, discardId: undefined, then: undefined })

    expect((await readPlayer(gameId, 'p0')).field).toEqual([dragon])
  })

  it('FREE-2 龍蛋 D001 手牌沒有龍卡：基本版與擴充版都不能召喚，狀態不變', async () => {
    const base = await arrangeSummon([], 'D001', { ONE: 3 })
    await withHand(base.gameId, base.card, ['F001'])
    await expect(service.tameCard(base.gameId, 'p0', base.card)).rejects.toThrow('不能召喚這張牌')
    const basePlayer = await readPlayer(base.gameId, 'p0')
    expect(basePlayer.hand).toContain(base.card)
    expect(basePlayer.field ?? []).toEqual([])

    const expansion = await arrangeSummon([], 'D001', { ONE: 3 })
    await withHand(expansion.gameId, expansion.card, ['F001'])
    await arrange(expansion.gameId, { isExpansionMode: true })
    await expect(service.tameCard(expansion.gameId, 'p0', expansion.card)).rejects.toThrow('不能召喚這張牌')
    expect((await readPlayer(expansion.gameId, 'p0')).hand).toContain(expansion.card)
  })

  it('FREE-3 幼年森靈 E001：棄 1 張手牌，免費召喚另 1 張；沒選擇時拒絕且不改狀態', async () => {
    const { gameId, card: spirit } = await arrangeSummon([], 'E001', {})
    const [dragon, fire, wind] = await withHand(gameId, spirit, ['D002', 'F001', 'A002'])

    await expect(service.tameCard(gameId, 'p0', spirit)).rejects.toThrow('必須選擇')
    expect((await readPlayer(gameId, 'p0')).hand).toEqual([spirit, dragon, fire, wind])

    await service.tameCard(gameId, 'p0', spirit, { targetId: dragon, discardId: fire })
    const player = await readPlayer(gameId, 'p0')
    expect(player.field).toEqual([spirit, dragon])
    expect(player.hand).toEqual([wind])
    const { cards, discardIds } = await readCards(gameId)
    expect(discardIds).toContain(fire)
    expect(cards[fire].location).toBe('DISCARD')
  })

  it('FREE-4 幼年森靈 E001 免費召喚龍蛋 D001，龍蛋接著免費召喚龍卡', async () => {
    const { gameId, card: spirit } = await arrangeSummon([], 'E001', {})
    const [egg, dragon, fire] = await withHand(gameId, spirit, ['D001', 'D002', 'F001'])

    await service.tameCard(gameId, 'p0', spirit, { targetId: egg, discardId: fire, then: { targetId: dragon } })

    const player = await readPlayer(gameId, 'p0')
    expect(player.field).toEqual([spirit, dragon])
    expect(player.hand ?? []).toEqual([])
    expect((await readCards(gameId)).discardIds).toEqual(expect.arrayContaining([fire, egg]))
  })

  it('FREE-5 免費召喚上場、沒有自動即時效果的牌同回合收回手牌，不退石頭', async () => {
    const { gameId, card: spirit } = await arrangeSummon([], 'E001', { ONE: 1 })
    const [hestia, discard] = await withHand(gameId, spirit, ['F001', 'A002'])
    await service.tameCard(gameId, 'p0', spirit, { targetId: hestia, discardId: discard })

    await service.returnCardToHand(gameId, 'p0', hestia)
    const player = await readPlayer(gameId, 'p0')
    expect(player.hand).toContain(hestia)
    expect(player.field).toEqual([spirit])
    expect(player.stones).toMatchObject({ ONE: 1 })
  })

  it('FREE-5c 龍蛋免費召喚 D007 但場上沒有其他牌可收回：不能免費召喚它，龍蛋也不能召喚', async () => {
    const { gameId, card: egg } = await arrangeSummon([], 'D001', { ONE: 4 })
    const [dragon] = await withHand(gameId, egg, ['D007'])
    await expect(service.tameCard(gameId, 'p0', egg, { targetId: dragon })).rejects.toThrow('免費召喚')
    const player = await readPlayer(gameId, 'p0')
    expect([player.hand, player.field ?? [], player.stones.ONE]).toEqual([[egg, dragon], [], 4])
  })

  it('FREE-5b 免費召喚的龍卡已結算即時效果：得分且不能收回', async () => {
    const { gameId, card: egg } = await arrangeSummon([], 'D001', { ONE: 3 })
    const [dragon] = await withHand(gameId, egg, ['D002'])
    const startScore = (await readPlayer(gameId, 'p0')).score
    await service.tameCard(gameId, 'p0', egg, { targetId: dragon })
    expect((await readPlayer(gameId, 'p0')).score).toBe(startScore + 5)

    await expect(service.returnCardToHand(gameId, 'p0', dragon)).rejects.toThrow('已結算召喚效果的牌不能撤銷')
    expect((await readPlayer(gameId, 'p0')).field).toEqual([dragon])
  })

  it('FREE-6 幼年森靈 E001 免費召喚龍蛋 D001 但手牌沒有龍卡：拒絕且不改狀態；手牌只剩兩張龍蛋時不能召喚', async () => {
    const { gameId, card: spirit } = await arrangeSummon([], 'E001', {})
    const [egg, fire] = await withHand(gameId, spirit, ['D001', 'F001'])
    await expect(service.tameCard(gameId, 'p0', spirit, { targetId: egg, discardId: fire })).rejects.toThrow('不能免費召喚')
    const player = await readPlayer(gameId, 'p0')
    expect([player.hand, player.field ?? []]).toEqual([[spirit, egg, fire], []])

    const eggs = await arrangeSummon([], 'E001', {})
    const [first, second] = await Promise.all([instanceOf(eggs.gameId, 'D001'), instanceOf(eggs.gameId, 'D002')])
    await arrange(eggs.gameId, {
      'players/p0/hand': [eggs.card, first, second],
      [`cards/${second}/cardId`]: 'D001',
      [`cards/${first}/ownerId`]: 'p0',
      [`cards/${second}/ownerId`]: 'p0',
    })
    await expect(service.tameCard(eggs.gameId, 'p0', eggs.card)).rejects.toThrow('不能召喚這張牌')
    expect((await readPlayer(eggs.gameId, 'p0')).hand).toEqual([eggs.card, first, second])
  })
})

describe('並發召喚', () => {
  it('CONC-1 同一張小惡魔 F002（0 費）同時召喚兩次：只成功一次，只拿一次效果石頭', async () => {
    const { gameId, card } = await arrangeSummon([], 'F002', { ONE: 1 })

    const results = await Promise.allSettled([
      service.tameCard(gameId, 'p0', card),
      service.tameCard(gameId, 'p0', card),
    ])

    expect(results.map(r => r.status).sort()).toEqual(['fulfilled', 'rejected'])
    const player = await readPlayer(gameId, 'p0')
    expect(player.field).toEqual([card])
    expect(player.hand ?? []).toEqual([])
    expect(player.stones).toMatchObject({ ONE: 3 })
  })

  it('CONC-2 同時召喚兩張不同的手牌：兩張都在場上，費用各付一次，沒有牌消失', async () => {
    const { gameId, card: first } = await arrangeSummon([], 'D002', { SIX: 1, ONE: 3 })
    const [second] = await withHand(gameId, first, ['A001'])

    const results = await Promise.allSettled([
      service.tameCard(gameId, 'p0', first),
      service.tameCard(gameId, 'p0', second),
    ])

    expect(results.map(r => r.status)).toEqual(['fulfilled', 'fulfilled'])
    const player = await readPlayer(gameId, 'p0')
    expect([...(player.field ?? [])].sort()).toEqual([first, second].sort())
    expect(player.hand ?? []).toEqual([])
    expect(player.stones).toMatchObject({ ONE: 0, SIX: 0 })
  })

  it('CONC-3 同時收回同一張剛召喚的牌兩次：只退一次石頭，手牌只有一張', async () => {
    const { gameId, card } = await arrangeSummon([], 'W014', { SIX: 1 })
    await service.tameCard(gameId, 'p0', card)

    const results = await Promise.allSettled([
      service.returnCardToHand(gameId, 'p0', card),
      service.returnCardToHand(gameId, 'p0', card),
    ])

    expect(results.map(r => r.status).sort()).toEqual(['fulfilled', 'rejected'])
    const player = await readPlayer(gameId, 'p0')
    expect(player.hand).toEqual([card])
    expect(player.stones).toMatchObject({ SIX: 1 })
  })

  it('CONC-4 持有 3 顆時同時拿兩顆：只成功一次，停在上限 4 顆', async () => {
    const { gameId } = await arrangeSummon([], 'D002', { ONE: 3 })

    const results = await Promise.allSettled([
      service.takeCoinFromBank(gameId, 'p0', StoneType.ONE),
      service.takeCoinFromBank(gameId, 'p0', StoneType.ONE),
    ])

    expect(results.map(r => r.status).sort()).toEqual(['fulfilled', 'rejected'])
    expect((await readPlayer(gameId, 'p0')).stones.ONE).toBe(4)
  })
})

describe('石頭上限', () => {
  it('LIMIT-1 未超過上限時不能手動丟石頭（召喚費用由系統扣，不會重複扣）', async () => {
    const { gameId } = await arrangeSummon([], 'D002', { SIX: 2 })
    await expect(service.returnCoinToBank(gameId, 'p0', StoneType.SIX)).rejects.toThrow('未超過上限')
    expect((await readPlayer(gameId, 'p0')).stones.SIX).toBe(2)
  })

  it('LIMIT-2 超過 4 顆時，召喚、賣牌、結束回合都被擋；丟到 4 顆後恢復', async () => {
    const { gameId, card } = await arrangeSummon([], 'D002', { ONE: 5, SIX: 1 })
    await expect(service.tameCard(gameId, 'p0', card)).rejects.toThrow('請先丟回 2 顆')
    await expect(service.passTurn(gameId, 'p0')).rejects.toThrow('石頭超過上限')

    await service.returnCoinToBank(gameId, 'p0', StoneType.ONE)
    await service.returnCoinToBank(gameId, 'p0', StoneType.ONE)
    await expect(service.returnCoinToBank(gameId, 'p0', StoneType.ONE)).rejects.toThrow('未超過上限')
    expect((await readPlayer(gameId, 'p0')).stones).toMatchObject({ ONE: 3, SIX: 1 })

    await service.tameCard(gameId, 'p0', card)
    await service.passTurn(gameId, 'p0')
  })

  it('LIMIT-3 屬性石也算顆數', async () => {
    const { gameId } = await arrangeSummon([], 'D002', { ONE: 4, [StoneType.FIRE]: 1 })
    await expect(service.passTurn(gameId, 'p0')).rejects.toThrow('請先丟回 1 顆')
  })

  it('LIMIT-5 單人房同樣套用石頭上限與降費', async () => {
    const { gameId, card } = await arrangeSummon(['A002'], 'D002', { ONE: 5 }, 1)
    await expect(service.passTurn(gameId, 'p0')).rejects.toThrow('請先丟回 1 顆')
    await service.returnCoinToBank(gameId, 'p0', StoneType.ONE)
    await service.tameCard(gameId, 'p0', card)
    expect((await readPlayer(gameId, 'p0')).stones).toMatchObject({ ONE: 0 })
  })

  it('LIMIT-4 場上有赫斯提亞 F001 時上限 6 顆', async () => {
    const { gameId } = await arrangeSummon(['F001'], 'D002', { ONE: 6 })
    await expect(service.takeCoinFromBank(gameId, 'p0', StoneType.ONE)).rejects.toThrow('石頭最多 6 顆')
    await expect(service.returnCoinToBank(gameId, 'p0', StoneType.ONE)).rejects.toThrow('未超過上限 6 顆')
  })
})
