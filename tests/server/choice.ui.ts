/** 需要玩家選擇的卡牌效果在真實畫面的流程。對局伺服器為本機 wrangler dev。 */
import { expect, test, type APIRequestContext, type Page } from '@playwright/test'
import { closeScoreModal, discardExcess, fetchRoom, gameIdOf, playStep, roomUrl, shot, startGame, type LiveRoom } from './ui-helpers'

interface RawCard { ownerId?: string; location?: string }

/** 沒有主人、符合條件的第一張牌。 */
const freeInstanceWhere = (room: LiveRoom, match: (card: { cardId: string; cost: number }) => boolean): string =>
  Object.entries(room.cards as Record<string, RawCard & { cardId: string; cost: number }>)
    .find(([, card]) => !card.ownerId && match(card))![0]

const freeInstance = (room: LiveRoom, cardId: string): string => freeInstanceWhere(room, card => card.cardId === cardId)

/** 等有限次數的動畫（視窗淡入、滑入）播完再截圖。 */
async function settledShot(page: Page, name: string): Promise<void> {
  await page.evaluate(() =>
    Promise.all(document.getAnimations()
      .filter(a => a.effect?.getComputedTiming().iterations !== Infinity)
      .map(a => a.finished.catch(() => undefined))))
  await shot(page, name)
}

async function patchRoom(request: APIRequestContext, gameId: string, values: Record<string, unknown>): Promise<void> {
  expect((await request.patch(roomUrl(gameId), { data: values })).ok()).toBe(true)
}

/** 兩人開局、打完獵捕進入行動階段，回傳輪到的玩家與另一位。 */
async function playToAction(pages: Page[]): Promise<{ gameId: string; room: LiveRoom; actorId: string; otherId: string; byId: Record<string, Page> }> {
  const gameId = gameIdOf(pages[0])
  const start = await fetchRoom(pages[0].request, gameId)
  const byId = Object.fromEntries(start.playerIds.map((id, i) => [id, pages[i]]))
  for (let step = 0; step < 20 && (await fetchRoom(pages[0].request, gameId)).status !== 'ACTION'; step++) {
    await playStep(byId, pages[0].request, gameId)
  }
  const room = await fetchRoom(pages[0].request, gameId)
  expect(room.status).toBe('ACTION')
  const actorId = room.playerIds[room.currentPlayerIndex]
  return { gameId, room, actorId, otherId: room.playerIds.find(id => id !== actorId)!, byId }
}

test('CHOICE-UI-1 召喚 E005：視窗列出手牌，取消不送出；選 1 張費用 2 的牌棄掉後得 2 分', async ({ browser }) => {
  test.setTimeout(180_000)
  const pages = await startGame(browser)
  const { gameId, room, actorId, byId } = await playToAction(pages)
  const page = byId[actorId]
  const e005 = freeInstance(room, 'E005')
  const f007 = freeInstanceWhere(room, card => card.cost === 2 && card.cardId !== 'E005')
  await patchRoom(page.request, gameId, {
    [`players/${actorId}/hand`]: [e005, f007],
    [`players/${actorId}/field`]: null,
    [`players/${actorId}/currentDrawnCards`]: null,
    [`players/${actorId}/stones`]: { ONE: 2, THREE: 0, SIX: 0 },
    [`players/${actorId}/score`]: 0,
    ...Object.fromEntries([e005, f007].flatMap(id => [[`cards/${id}/ownerId`, actorId], [`cards/${id}/location`, 'HAND']])),
  })

  const modal = page.getByTestId('choice-effect-modal')
  await page.getByTestId(`hand-card-${e005}`).click()
  await page.getByRole('button', { name: /召喚/ }).click()
  await expect(modal).toBeVisible()
  await expect(modal.getByTestId('choice-confirm')).toBeDisabled()
  await expect(modal.locator('[data-testid^="choice-option-"]')).toHaveCount(1)
  await settledShot(page, 'choice-summon-e005')

  await modal.getByTestId('choice-cancel').click()
  await expect(modal).toBeHidden()
  expect((await fetchRoom(page.request, gameId)).players[actorId].hand).toEqual([e005, f007])

  await page.getByTestId(`hand-card-${e005}`).click()
  await page.getByRole('button', { name: /召喚/ }).click()
  await modal.getByTestId(`choice-option-${f007}`).click()
  await expect(modal.getByTestId(`choice-option-${f007}`)).toHaveAttribute('aria-pressed', 'true')
  await modal.getByTestId('choice-confirm').click()
  await expect(modal).toBeHidden()

  await expect.poll(async () => {
    const now = await fetchRoom(page.request, gameId)
    const me = now.players[actorId]
    return [me.field ?? [], me.hand ?? [], me.score, (now.cards as Record<string, RawCard>)[f007].location]
  }).toEqual([[e005], [], 2, 'DISCARD'])
  await closeScoreModal(page)
  await settledShot(page, 'choice-summon-e005-done')
  await Promise.all(pages.map(p => p.context().close()))
})

test('CHOICE-UI-2 結算 E003：返回會回到結算確認；選對手後奪 1 分', async ({ browser }) => {
  test.setTimeout(180_000)
  const pages = await startGame(browser)
  const { gameId, room, actorId, otherId, byId } = await playToAction(pages)
  const e003 = freeInstance(room, 'E003')
  await patchRoom(pages[0].request, gameId, {
    [`players/${actorId}/field`]: [e003],
    [`players/${actorId}/hand`]: null,
    [`players/${actorId}/currentDrawnCards`]: null,
    [`players/${actorId}/score`]: 4,
    [`players/${otherId}/field`]: null,
    [`players/${otherId}/hand`]: null,
    [`players/${otherId}/currentDrawnCards`]: null,
    [`players/${otherId}/score`]: 3,
    [`cards/${e003}/ownerId`]: actorId,
    [`cards/${e003}/location`]: 'FIELD',
  })

  for (const playerId of [actorId, otherId]) {
    await discardExcess(byId[playerId], pages[0].request, gameId, playerId)
    await byId[playerId].getByTitle('結束你的回合').click()
    await expect.poll(async () => {
      const now = await fetchRoom(pages[0].request, gameId)
      return now.status === 'RESOLUTION' || now.playerIds[now.currentPlayerIndex] !== playerId
    }).toBe(true)
  }
  await expect.poll(async () => (await fetchRoom(pages[0].request, gameId)).resolutionState?.pendingCards?.[actorId] ?? []).toEqual([e003])
  for (let i = 0; i < 2; i++) {
    const now = await fetchRoom(pages[0].request, gameId)
    const current = now.playerIds[now.currentPlayerIndex]
    if (current === actorId) break
    await byId[current].getByTestId('finish-resolution-btn').click()
    await expect.poll(async () => (await fetchRoom(pages[0].request, gameId)).currentPlayerIndex).not.toBe(now.currentPlayerIndex)
  }

  const page = byId[actorId]
  const modal = page.getByTestId('choice-effect-modal')
  await page.getByTestId(`player-field-${actorId}`).getByTestId(`card-compact-${e003}`).click()
  await page.getByTestId('resolution-confirm-button').click()
  await expect(modal).toBeVisible()
  await expect(modal.getByTestId(`choice-option-${otherId}`)).toBeVisible()
  await expect(modal.getByTestId(`choice-option-${actorId}`)).toHaveCount(0)
  await settledShot(page, 'choice-resolution-e003')

  await modal.getByTestId('choice-cancel').click()
  await expect(modal).toBeHidden()
  await expect(page.getByTestId('resolution-confirm-button')).toBeVisible()
  await page.getByTestId('resolution-confirm-button').click()
  await modal.getByTestId(`choice-option-${otherId}`).click()
  await modal.getByTestId('choice-confirm').click()
  await expect(modal).toBeHidden()

  await expect.poll(async () => {
    const now = await fetchRoom(pages[0].request, gameId)
    return [now.players[actorId].score, now.players[otherId].score]
  }).toEqual([5, 2])
  await closeScoreModal(page)
  await settledShot(page, 'choice-resolution-e003-done')
  await Promise.all(pages.map(p => p.context().close()))
})

test('CHOICE-UI-3 召喚 W011：召喚者只選玩家；對手有 2 張龍時由對手在自己畫面選，召喚者看到等待提示', async ({ browser }) => {
  test.setTimeout(180_000)
  const pages = await startGame(browser)
  const { gameId, room, actorId, otherId, byId } = await playToAction(pages)
  const w011 = freeInstance(room, 'W011')
  const d002 = freeInstance(room, 'D002')
  const d008 = freeInstance(room, 'D008')
  await patchRoom(pages[0].request, gameId, {
    [`players/${actorId}/hand`]: [w011],
    [`players/${actorId}/field`]: null,
    [`players/${actorId}/currentDrawnCards`]: null,
    [`players/${actorId}/stones`]: { ONE: 0, THREE: 0, SIX: 2 },
    [`players/${actorId}/score`]: 0,
    [`players/${otherId}/field`]: [d002, d008],
    [`cards/${w011}/ownerId`]: actorId,
    [`cards/${w011}/location`]: 'HAND',
    ...Object.fromEntries([d002, d008].flatMap(id => [[`cards/${id}/ownerId`, otherId], [`cards/${id}/location`, 'FIELD']])),
  })

  const page = byId[actorId]
  const modal = page.getByTestId('choice-effect-modal')
  await page.getByTestId(`hand-card-${w011}`).click()
  await page.getByRole('button', { name: /召喚/ }).click()
  await expect(modal).toBeVisible()
  await expect(modal.getByTestId(`choice-option-${otherId}`)).toBeVisible()
  await expect(modal.getByTestId(`choice-option-${actorId}`)).toHaveCount(0)
  await expect(modal.locator('[data-testid^="choice-option-"]')).toHaveCount(1)
  await settledShot(page, 'choice-hunter-pick-player')
  await modal.getByTestId(`choice-option-${otherId}`).click()
  await modal.getByTestId('choice-confirm').click()
  await expect(modal).toBeHidden()

  await expect.poll(async () => (await fetchRoom(page.request, gameId)).hunterDiscard?.targetPlayerId).toBe(otherId)
  await closeScoreModal(page)
  await expect(page.getByTestId('hunter-wait-banner')).toContainText('等待')
  await expect(page.getByText('點擊畫面關閉')).toHaveCount(0, { timeout: 15_000 })
  await settledShot(page, 'choice-hunter-summoner-waits')

  const target = byId[otherId]
  const discard = target.getByTestId('hunter-discard-modal')
  await expect(discard).toBeVisible()
  await expect(discard.locator('[data-testid^="hunter-discard-option-"]')).toHaveCount(2)
  await expect(target.getByTestId('hunter-wait-banner')).toHaveCount(0)
  await expect(target.getByText('點擊畫面關閉')).toHaveCount(0, { timeout: 15_000 })
  await settledShot(target, 'choice-hunter-target-picks')
  await discard.getByTestId(`hunter-discard-option-${d008}`).click()
  await discard.getByTestId('hunter-discard-confirm').click()
  await expect(discard).toBeHidden()

  await expect.poll(async () => {
    const now = await fetchRoom(page.request, gameId)
    return [now.players[otherId].field ?? [], (now.cards as Record<string, RawCard>)[d008].location, now.players[actorId].score, now.hunterDiscard ?? null]
  }).toEqual([[d002], 'DISCARD', 7, null])
  await expect(page.getByTestId('hunter-wait-banner')).toHaveCount(0)
  await settledShot(page, 'choice-hunter-done')
  await Promise.all(pages.map(p => p.context().close()))
})
