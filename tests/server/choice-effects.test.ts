/**
 * 需要玩家選擇的卡牌效果：召喚與結算都由呼叫端傳入選擇，伺服端（或交易內）驗證。
 * 不合法的選擇要被拒絕，且房間狀態不變。
 */
import { describe, expect, it } from 'vitest'
import { multiplayerGameService as service } from './service'
import { arrange, finishHunting, instanceOf, readGame, readPlayer, startRoom } from './helpers'
import { server } from './harness'

const expireHunterDiscard = (gameId: string, now: number) => server.expireHunterDiscard(gameId, now)

interface CardState { location?: string; ownerId?: string }
const readCards = async (gameId: string) =>
  (await readGame(gameId)) as unknown as { cards: Record<string, CardState>; discardIds?: string[]; deckIds?: string[] }

/** p0 行動中、回合 3：場上 fieldCardIds，手牌 handCardIds（第一張是要召喚的牌），石頭照 stones。 */
async function arrangeSummon(fieldCardIds: string[], handCardIds: string[], stones: Record<string, number>) {
  const gameId = await startRoom(2)
  await finishHunting(gameId)
  const field = await Promise.all(fieldCardIds.map(id => instanceOf(gameId, id)))
  const hand = await Promise.all(handCardIds.map(id => instanceOf(gameId, id)))
  await arrange(gameId, {
    currentRound: 3,
    'players/p0/field': field,
    'players/p0/hand': hand,
    'players/p0/stones': { ONE: 0, THREE: 0, SIX: 0, ...stones },
    ...Object.fromEntries(field.map(id => [`cards/${id}/location`, 'FIELD'])),
    ...Object.fromEntries([...field, ...hand].map(id => [`cards/${id}/ownerId`, 'p0'])),
    ...Object.fromEntries(hand.map(id => [`cards/${id}/location`, 'HAND'])),
  })
  return { gameId, field, hand }
}

/** p0 場上放 p0CardId 後兩人都結束行動，進入結算且輪到 p0。 */
async function arrangeResolution(
  p0CardId: string,
  values: Record<string, unknown> | ((gameId: string, card: string) => Promise<Record<string, unknown>>) = {},
) {
  const gameId = await startRoom(2)
  await finishHunting(gameId)
  const card = await instanceOf(gameId, p0CardId)
  await arrange(gameId, {
    'players/p0/field': [card],
    'players/p1/field': null,
    [`cards/${card}/location`]: 'FIELD',
    [`cards/${card}/ownerId`]: 'p0',
    ...(typeof values === 'function' ? await values(gameId, card) : values),
  })
  await service.passTurn(gameId, 'p0')
  await service.passTurn(gameId, 'p1')
  return { gameId, card }
}

describe('召喚時選擇的即時效果', () => {
  it('CHOICE-1 E005 棄 1 張手牌得到其費用的分數；沒選或選了不在手上的牌時拒絕且不改狀態', async () => {
    const { gameId, hand: [e005, f007] } = await arrangeSummon([], ['E005', 'F007'], { ONE: 2 })
    const { score } = await readPlayer(gameId, 'p0')
    const other = await instanceOf(gameId, 'E003')

    await expect(service.tameCard(gameId, 'p0', e005)).rejects.toThrow('請選擇 1 張牌')
    await expect(service.tameCard(gameId, 'p0', e005, undefined, { [e005]: { cardIds: [other] } })).rejects.toThrow('不符合效果條件')
    const unchanged = await readPlayer(gameId, 'p0')
    expect([unchanged.hand, unchanged.field ?? [], unchanged.stones.ONE, unchanged.score]).toEqual([[e005, f007], [], 2, score])

    await service.tameCard(gameId, 'p0', e005, undefined, { [e005]: { cardIds: [f007] } })
    const player = await readPlayer(gameId, 'p0')
    expect([player.field, player.hand ?? [], player.score]).toEqual([[e005], [], score + 2])
    const { cards, discardIds } = await readCards(gameId)
    expect([discardIds, cards[f007].location]).toEqual([expect.arrayContaining([f007]), 'DISCARD'])
  })

  it('CHOICE-2 D007 收回另 1 張場上牌得到其費用的分數；場上沒有其他牌時不能召喚', async () => {
    const lonely = await arrangeSummon([], ['D007'], { THREE: 1, SIX: 1 })
    await expect(service.tameCard(lonely.gameId, 'p0', lonely.hand[0])).rejects.toThrow('無法完整執行')
    expect((await readPlayer(lonely.gameId, 'p0')).hand).toEqual(lonely.hand)

    const { gameId, field: [e003], hand: [d007] } = await arrangeSummon(['E003'], ['D007'], { THREE: 1, SIX: 1 })
    const { score } = await readPlayer(gameId, 'p0')
    await expect(service.tameCard(gameId, 'p0', d007, undefined, { [d007]: { cardIds: [d007] } })).rejects.toThrow('不符合效果條件')
    await service.tameCard(gameId, 'p0', d007, undefined, { [d007]: { cardIds: [e003] } })
    const player = await readPlayer(gameId, 'p0')
    expect([player.field, player.hand, player.score]).toEqual([[d007], [e003], score + 1])
    expect((await readCards(gameId)).cards[e003].location).toBe('HAND')
  })

  it('CHOICE-3 W010 選兩個不同選項：抽 1 張、得 4 分；重複選項拒絕', async () => {
    const { gameId, hand: [w010] } = await arrangeSummon([], ['W010'], { ONE: 4 })
    const before = await readPlayer(gameId, 'p0')
    const deckBefore = (await readCards(gameId)).deckIds?.length ?? 0
    await expect(service.tameCard(gameId, 'p0', w010, undefined, { [w010]: { options: ['DRAW', 'DRAW'] } })).rejects.toThrow('兩個不同')
    await service.tameCard(gameId, 'p0', w010, undefined, { [w010]: { options: ['DRAW', 'POINTS'] } })
    const player = await readPlayer(gameId, 'p0')
    expect([player.field, player.hand?.length ?? 0, player.score]).toEqual([[w010], 1, before.score + 4])
    expect((await readCards(gameId)).deckIds?.length ?? 0).toBe(deckBefore - 1)
  })

  it('CHOICE-4 選擇格式不正確時拒絕', async () => {
    const { gameId, hand: [e005, f007] } = await arrangeSummon([], ['E005', 'F007'], { ONE: 2 })
    await expect(service.tameCard(gameId, 'p0', e005, undefined, { [e005]: { cardIds: f007 } as never })).rejects.toThrow('選擇格式不正確')
    expect((await readPlayer(gameId, 'p0')).hand).toEqual([e005, f007])
  })

  it('CHOICE-9 D008 複製場上 E005 的即時效果並再選要棄的手牌；場上沒有即時效果牌時不能召喚', async () => {
    const lonely = await arrangeSummon([], ['D008'], { THREE: 1, SIX: 1 })
    await expect(service.tameCard(lonely.gameId, 'p0', lonely.hand[0])).rejects.toThrow('無法完整執行')
    expect((await readPlayer(lonely.gameId, 'p0')).hand).toEqual(lonely.hand)

    const { gameId, field: [e005], hand: [d008, f007] } = await arrangeSummon(['E005'], ['D008', 'F007'], { THREE: 1, SIX: 1 })
    const { score } = await readPlayer(gameId, 'p0')
    await expect(service.tameCard(gameId, 'p0', d008, undefined, { [d008]: { cardIds: [e005] } })).rejects.toThrow()
    expect((await readPlayer(gameId, 'p0')).hand).toEqual([d008, f007])

    await service.tameCard(gameId, 'p0', d008, undefined, { [d008]: { cardIds: [e005], copy: { cardIds: [f007] } } })
    const player = await readPlayer(gameId, 'p0')
    expect([player.field, player.hand ?? [], player.score]).toEqual([[e005, d008], [], score + 2])
    expect((await readCards(gameId)).cards[f007].location).toBe('DISCARD')
  })
})

describe('結算時選擇的結算效果', () => {
  it('CHOICE-5 E003 從指定對手奪 1 分；指定自己時拒絕且不改狀態', async () => {
    const { gameId, card } = await arrangeResolution('E003', { 'players/p0/score': 4, 'players/p1/score': 3 })
    expect((await readGame(gameId)).resolutionState?.pendingCards?.p0).toEqual([card])
    await expect(service.processResolutionCard(gameId, 'p0', card, true, { targetPlayerId: 'p0' })).rejects.toThrow('請選擇一位對手')
    expect([(await readPlayer(gameId, 'p0')).score, (await readPlayer(gameId, 'p1')).score]).toEqual([4, 3])

    await service.processResolutionCard(gameId, 'p0', card, true, { targetPlayerId: 'p1' })
    expect([(await readPlayer(gameId, 'p0')).score, (await readPlayer(gameId, 'p1')).score]).toEqual([5, 2])
    await service.finishResolution(gameId, 'p0')
  })

  it('CHOICE-6 E007 失去 2 分換 1 顆 6 點石；分數不足的選項拒絕', async () => {
    const { gameId, card } = await arrangeResolution('E007', { 'players/p0/score': 2, 'players/p0/stones': { ONE: 0, THREE: 0, SIX: 0 } })
    await service.processResolutionCard(gameId, 'p0', card, true, { option: 'LOSE_2' })
    const player = await readPlayer(gameId, 'p0')
    expect([player.score, player.stones.SIX]).toEqual([0, 1])

    const poor = await arrangeResolution('E007', { 'players/p0/score': 1 })
    await expect(service.processResolutionCard(poor.gameId, 'p0', poor.card, true, { option: 'LOSE_2' })).rejects.toThrow('分數不足')
    expect((await readPlayer(poor.gameId, 'p0')).score).toBe(1)
  })

  it('CHOICE-7 E012 從棄牌堆拿回 1 張土屬性牌', async () => {
    let earth = ''
    let fire = ''
    const { gameId, card } = await arrangeResolution('E012', async id => {
      earth = await instanceOf(id, 'E004')
      fire = await instanceOf(id, 'F001')
      return { discardIds: [earth, fire], [`cards/${earth}/location`]: 'DISCARD', [`cards/${fire}/location`]: 'DISCARD' }
    })
    await expect(service.processResolutionCard(gameId, 'p0', card, true, { cardIds: [fire] })).rejects.toThrow('不符合效果條件')
    await service.processResolutionCard(gameId, 'p0', card, true, { cardIds: [earth] })
    const { cards, discardIds } = await readCards(gameId)
    expect([discardIds, cards[earth].location, cards[earth].ownerId]).toEqual([[fire], 'HAND', 'p0'])
    expect((await readPlayer(gameId, 'p0')).hand).toContain(earth)
  })

  it('CHOICE-8 E010 手牌是空的時不列入待處理，可以直接結束結算', async () => {
    const { gameId } = await arrangeResolution('E010', { 'players/p0/hand': null })
    expect((await readGame(gameId)).resolutionState?.pendingCards?.p0 ?? []).toEqual([])
    await service.finishResolution(gameId, 'p0')
  })

  it('CHOICE-10 A008 複製場上 W008 的結算效果得 1 顆 3 點石；選自己時拒絕', async () => {
    let w008 = ''
    const { gameId, card: a008 } = await arrangeResolution('A008', async (id, a008Id) => {
      w008 = await instanceOf(id, 'W008')
      return { 'players/p0/field': [a008Id, w008], 'players/p0/stones': { ONE: 0, THREE: 0, SIX: 0 }, [`cards/${w008}/location`]: 'FIELD', [`cards/${w008}/ownerId`]: 'p0' }
    })
    await expect(service.processResolutionCard(gameId, 'p0', a008, true, { cardIds: [a008] })).rejects.toThrow('不符合效果條件')
    expect((await readPlayer(gameId, 'p0')).stones.THREE).toBe(0)

    await service.processResolutionCard(gameId, 'p0', a008, true, { cardIds: [w008] })
    expect((await readPlayer(gameId, 'p0')).stones.THREE).toBe(1)
  })

  it('CHOICE-11 W011 召喚者指定對手；對手只有 1 張龍時直接棄掉並得 7 分；場上沒有龍時不能召喚', async () => {
    const lonely = await arrangeSummon([], ['W011'], { ONE: 1, THREE: 1 })
    await arrange(lonely.gameId, { 'players/p1/field': null })
    await expect(service.tameCard(lonely.gameId, 'p0', lonely.hand[0])).rejects.toThrow('無法完整執行')

    const { gameId, hand: [w011] } = await arrangeSummon([], ['W011'], { ONE: 1, THREE: 1 })
    const dragon = await instanceOf(gameId, 'D002')
    await arrange(gameId, { 'players/p1/field': [dragon], [`cards/${dragon}/location`]: 'FIELD', [`cards/${dragon}/ownerId`]: 'p1' })
    const { score } = await readPlayer(gameId, 'p0')
    await expect(service.tameCard(gameId, 'p0', w011, undefined, { [w011]: { targetPlayerId: 'p0' } })).rejects.toThrow('請選擇場上有')

    await service.tameCard(gameId, 'p0', w011, undefined, { [w011]: { targetPlayerId: 'p1' } })
    expect((await readPlayer(gameId, 'p0')).score).toBe(score + 7)
    expect((await readPlayer(gameId, 'p1')).field ?? []).toEqual([])
    const { cards, discardIds } = await readCards(gameId)
    expect([discardIds, cards[dragon].location]).toEqual([expect.arrayContaining([dragon]), 'DISCARD'])
    expect((await readGame(gameId)).hunterDiscard).toBeUndefined()
    await service.passTurn(gameId, 'p0')
  })

  /** p0 手上有 W011，p1 場上有兩張龍。 */
  async function arrangeHunterWait() {
    const { gameId, hand: [w011] } = await arrangeSummon([], ['W011'], { ONE: 1, THREE: 1 })
    const dragons = [await instanceOf(gameId, 'D002'), await instanceOf(gameId, 'D008')]
    await arrange(gameId, {
      'players/p1/field': dragons,
      ...Object.fromEntries(dragons.flatMap(id => [[`cards/${id}/location`, 'FIELD'], [`cards/${id}/ownerId`, 'p1']])),
    })
    const before = Date.now()
    await service.tameCard(gameId, 'p0', w011, undefined, { [w011]: { targetPlayerId: 'p1' } })
    return { gameId, w011, dragons, before }
  }

  it('CHOICE-11a 被指定的玩家有 2 張以上時進入等待，由該玩家自己選；等待中召喚者不能行動', async () => {
    const { gameId, w011, dragons, before } = await arrangeHunterWait()
    const waiting = (await readGame(gameId)).hunterDiscard
    expect(waiting).toMatchObject({ playerId: 'p0', targetPlayerId: 'p1', sourceId: w011, candidateIds: dragons })
    expect(waiting!.deadline).toBeGreaterThanOrEqual(before + 60_000)
    expect((await readPlayer(gameId, 'p1')).field).toEqual(dragons)
    await expect(service.passTurn(gameId, 'p0')).rejects.toThrow('等待')

    await expect(service.resolveHunterDiscard(gameId, 'p0', dragons[1])).rejects.toThrow('只有被指定的玩家')
    const outsider = await instanceOf(gameId, 'F002')
    await expect(service.resolveHunterDiscard(gameId, 'p1', outsider)).rejects.toThrow('請選擇')

    await service.resolveHunterDiscard(gameId, 'p1', dragons[1])
    expect((await readPlayer(gameId, 'p1')).field).toEqual([dragons[0]])
    const { cards } = await readCards(gameId)
    expect(cards[dragons[1]].location).toBe('DISCARD')
    expect((await readGame(gameId)).hunterDiscard).toBeUndefined()
    await expect(service.resolveHunterDiscard(gameId, 'p1', dragons[0])).rejects.toThrow('沒有')
    await service.passTurn(gameId, 'p0')
  })

  it('CHOICE-11b 被指定的玩家逾時（含斷線）時自動棄第一張，未到期不動', async () => {
    const { gameId, dragons } = await arrangeHunterWait()
    const { deadline } = (await readGame(gameId)).hunterDiscard!
    expect(await expireHunterDiscard(gameId, deadline - 1)).toBe(false)
    expect((await readPlayer(gameId, 'p1')).field).toEqual(dragons)

    expect(await expireHunterDiscard(gameId, deadline)).toBe(true)
    expect((await readPlayer(gameId, 'p1')).field).toEqual([dragons[1]])
    expect((await readCards(gameId)).cards[dragons[0]].location).toBe('DISCARD')
    expect((await readGame(gameId)).hunterDiscard).toBeUndefined()
    expect(server.hunterDeadline(gameId)).toBeNull()
    await service.passTurn(gameId, 'p0')
  })

  it('CHOICE-11c 指定自己且自己有 2 張以上時，同樣由自己選', async () => {
    const { gameId, hand: [w011] } = await arrangeSummon(['D002', 'D008'], ['W011'], { ONE: 1, THREE: 1 })
    const [d002, d008] = (await readPlayer(gameId, 'p0')).field!
    await arrange(gameId, { 'players/p1/field': null })
    await service.tameCard(gameId, 'p0', w011, undefined, { [w011]: { targetPlayerId: 'p0' } })
    expect((await readGame(gameId)).hunterDiscard).toMatchObject({ targetPlayerId: 'p0', candidateIds: [d002, d008] })
    expect(server.hunterDeadline(gameId)).toEqual(expect.any(Number))
    await service.resolveHunterDiscard(gameId, 'p0', d008)
    expect((await readPlayer(gameId, 'p0')).field).toEqual([d002, w011])
  })

  it('CHOICE-12 A005 召喚後在行動階段發動場上 W008 的結算效果，處理完前不能結束回合', async () => {
    const { gameId, field: [w008], hand: [a005] } = await arrangeSummon(['W008'], ['A005'], { ONE: 1, THREE: 1 })
    await service.tameCard(gameId, 'p0', a005)
    const game = await readGame(gameId)
    expect(game.status).toBe('ACTION')
    expect(game.resolutionState?.genie?.playerId).toBe('p0')
    expect(game.resolutionState?.pendingCards?.p0).toEqual([w008])
    await expect(service.passTurn(gameId, 'p0')).rejects.toThrow('精靈')

    await service.processResolutionCard(gameId, 'p0', w008, true)
    expect((await readPlayer(gameId, 'p0')).stones.THREE).toBe(1)
    expect((await readGame(gameId)).resolutionState?.genie).toBeUndefined()
    await service.passTurn(gameId, 'p0')
  })

  it('CHOICE-13 A005 場上沒有可發動的結算效果時直接結束，不留待處理', async () => {
    const { gameId, hand: [a005] } = await arrangeSummon([], ['A005'], { ONE: 1, THREE: 1 })
    await service.tameCard(gameId, 'p0', a005)
    expect((await readGame(gameId)).resolutionState?.genie).toBeUndefined()
    await service.passTurn(gameId, 'p0')
  })

  it('CHOICE-14 D008 複製場上的 A005 時同樣發動 W008 的結算效果', async () => {
    const { gameId, field: [w008, a005], hand: [d008] } = await arrangeSummon(['W008', 'A005'], ['D008'], { THREE: 1, SIX: 1 })
    await service.tameCard(gameId, 'p0', d008, undefined, { [d008]: { cardIds: [a005] } })
    expect((await readGame(gameId)).resolutionState?.pendingCards?.p0).toEqual([w008])
    await service.processResolutionCard(gameId, 'p0', w008, true)
    expect((await readPlayer(gameId, 'p0')).stones.THREE).toBe(1)
    await service.passTurn(gameId, 'p0')
  })
})
