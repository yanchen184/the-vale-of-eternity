/**
 * 降費、撤銷召喚退款、石頭上限的回歸測試，對應 openspec/specs 的條件編號。
 */
import { describe, expect, it } from 'vitest'
import { multiplayerGameService as service } from '@/services/multiplayer-game'
import { StoneType } from '@/types/cards'
import { arrange, finishHunting, instanceOf, readGame, readPlayer, startRoom } from './helpers'

/** p0 行動中、回合 3，場上放 fieldIds，手牌放 handCardId，石頭照 stones。 */
async function arrangeSummon(fieldCardIds: string[], handCardId: string, stones: Record<string, number>) {
  const gameId = await startRoom(2)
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
    ['COST-3 駿鷹 A006 讓風屬性 A003 費用 3 → 1', ['A006'], 'A003', { ONE: 1 }, { ONE: 0 }],
    ['COST-4 飛馬與駿鷹疊加，A003 費用 3 → 0', ['A002', 'A006'], 'A003', { ONE: 1 }, { ONE: 1 }],
  ])('%s', async (_name, field, handCard, stones, after) => {
    const { gameId, card } = await arrangeSummon(field as string[], handCard as string, stones)
    await service.tameCard(gameId, 'p0', card)
    const player = await readPlayer(gameId, 'p0')
    expect(player.field).toContain(card)
    expect(player.stones).toMatchObject(after)
  })
})

describe('撤銷召喚', () => {
  it('UNDO-1 同回合把剛召喚的牌收回手牌，退還付出的石頭', async () => {
    const { gameId, card } = await arrangeSummon([], 'D002', { THREE: 1, SIX: 1 })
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

  it('UNDO-2 前幾回合召喚的牌收回手牌，不退石頭', async () => {
    const { gameId, card } = await arrangeSummon([], 'D002', { SIX: 1 })
    await service.tameCard(gameId, 'p0', card)
    await arrange(gameId, { currentRound: 4 })
    await service.returnCardToHand(gameId, 'p0', card)
    expect((await readPlayer(gameId, 'p0')).stones).toMatchObject({ SIX: 0 })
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

  it('LIMIT-4 場上有赫斯提亞 F001 時上限 6 顆', async () => {
    const { gameId } = await arrangeSummon(['F001'], 'D002', { ONE: 6 })
    await expect(service.takeCoinFromBank(gameId, 'p0', StoneType.ONE)).rejects.toThrow('石頭最多 6 顆')
    await expect(service.returnCoinToBank(gameId, 'p0', StoneType.ONE)).rejects.toThrow('未超過上限 6 顆')
  })
})
