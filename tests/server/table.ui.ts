/** 多人桌面、重新整理後接續、擴充版完整局的真實畫面流程。對局伺服器為本機 wrangler dev。 */
import { expect, test, type Page } from '@playwright/test'
import { expectFinalStandings, fetchRoom, gameIdOf, playStep, roomUrl, shot, startGame, type LiveRoom } from './ui-helpers'

async function playersById(pages: Page[]): Promise<{ gameId: string; byId: Record<string, Page>; room: LiveRoom }> {
  const gameId = gameIdOf(pages[0])
  const room = await fetchRoom(pages[0].request, gameId)
  return { gameId, room, byId: Object.fromEntries(room.playerIds.map((id, i) => [id, pages[i]])) }
}

/** 每一頁左側都列出自己以外的玩家。 */
async function expectOtherPlayersListed(pages: Page[], room: LiveRoom): Promise<void> {
  for (const [i, page] of pages.entries()) {
    for (const [j, playerId] of room.playerIds.entries()) {
      if (i !== j) await expect(page.getByTestId(`other-player-${playerId}`)).toContainText(room.players[playerId].name)
    }
  }
}

/** 行動階段每一頁的場地區都有所有玩家的場地。 */
async function expectAllFieldsShown(pages: Page[], room: LiveRoom): Promise<void> {
  for (const page of pages) {
    for (const playerId of room.playerIds) {
      await expect(page.getByTestId(`player-field-${playerId}`)).toContainText(room.players[playerId].name)
    }
  }
}

for (const players of [3, 4]) {
  test(`TABLE-${players} ${players} 人：每一頁都顯示所有玩家，打完第 1 回合進第 2 回合`, async ({ browser }) => {
    test.setTimeout(300_000)
    const pages = await startGame(browser, { players })
    const { gameId, byId, room } = await playersById(pages)
    expect(room.playerIds).toHaveLength(players)
    await expectOtherPlayersListed(pages, room)
    for (const [i, page] of pages.entries()) await shot(page, `${players}p-hunting-seat${i}`)

    let summoned = 0
    let fieldsChecked = false
    for (let step = 0; step < 60; step++) {
      const current = await fetchRoom(pages[0].request, gameId)
      if (current.currentRound !== 1) break
      if (current.status === 'ACTION' && !fieldsChecked) {
        await expectAllFieldsShown(pages, current)
        for (const [i, page] of pages.entries()) await shot(page, `${players}p-action-seat${i}`)
        fieldsChecked = true
      }
      summoned += (await playStep(byId, pages[0].request, gameId)).summoned
    }
    expect(fieldsChecked).toBe(true)
    const after = await fetchRoom(pages[0].request, gameId)
    expect(after.currentRound).toBe(2)
    expect(after.status).toBe('HUNTING')
    for (const page of pages) await expect(page.getByText('第 2 回合').first()).toBeVisible()
    await expectOtherPlayersListed(pages, after)
    for (const [i, page] of pages.entries()) await shot(page, `${players}p-round2-seat${i}`)
    console.info(`TABLE-${players}`, JSON.stringify({ summoned }))
    await Promise.all(pages.map(page => page.context().close()))
  })
}

interface Frame { type?: string; id?: string; ok?: boolean; value?: unknown }

/** 訂閱推送的值裡這位玩家的 1 點石數（訂閱路徑可能是整局、全部玩家或單一玩家）。 */
function onesIn(value: unknown, playerId: string): number | undefined {
  const node = value as { players?: Record<string, { stones?: { ONE?: number } }>; stones?: { ONE?: number } } & Record<string, { stones?: { ONE?: number } }>
  return (node?.players?.[playerId] ?? node?.[playerId] ?? node)?.stones?.ONE
}

test('DISCARD-1 丟石：伺服器先推送新的石頭數再回覆結果，按鈕解鎖時畫面已是新的石頭數', async ({ browser }) => {
  test.setTimeout(300_000)
  const pages = await startGame(browser)
  const { gameId, byId } = await playersById(pages)
  for (let step = 0; step < 20 && (await fetchRoom(pages[0].request, gameId)).status !== 'ACTION'; step++) {
    await playStep(byId, pages[0].request, gameId)
  }
  const room = await fetchRoom(pages[0].request, gameId)
  expect(room.status).toBe('ACTION')
  const actorId = room.playerIds[room.currentPlayerIndex]
  const actor = byId[actorId]
  const stones = { ...(room.players[actorId].stones as Record<string, number>), ONE: 7 }
  expect((await actor.request.patch(roomUrl(gameId), { data: { [`players/${actorId}/stones`]: stones } })).ok()).toBe(true)

  const frames: Frame[] = []
  actor.on('websocket', ws => ws.on('framereceived', ({ payload }) => frames.push(JSON.parse(String(payload)) as Frame)))
  await actor.reload()
  const button = actor.getByTestId('discard-stone-ONE')
  await expect(button).toBeEnabled()
  const status = actor.getByTestId('stone-limit-status')
  const busy = status.locator('[aria-busy="true"]')

  for (const expected of [6, 5]) {
    const start = frames.length
    await button.click()
    await expect(busy).toHaveCount(0)
    // 解鎖的那一刻畫面就是新的石頭數，不必再等下一次推送
    await expect(button).toContainText(`（${expected}）`, { timeout: 1 })
    const after = frames.slice(start)
    const result = after.findIndex(f => f.type === 'result' && f.ok === true)
    const value = after.findIndex(f => f.type === 'value' && onesIn(f.value, actorId) === expected)
    expect(result).toBeGreaterThanOrEqual(0)
    expect(value).toBeGreaterThanOrEqual(0)
    expect(value).toBeLessThan(result)
  }
  await shot(actor, 'discard-after')
  expect(((await fetchRoom(actor.request, gameId)).players[actorId].stones as Record<string, number>).ONE).toBe(5)
  await Promise.all(pages.map(page => page.context().close()))
})

test('RECONNECT-1 行動階段重新整理頁面，手牌、場上、石頭與輪次照資料庫還原，並能繼續打完回合', async ({ browser }) => {
  test.setTimeout(300_000)
  const pages = await startGame(browser)
  const { gameId, byId, room } = await playersById(pages)
  const guestId = room.playerIds[1]
  const guest = byId[guestId]

  for (let step = 0; step < 20 && (await fetchRoom(pages[0].request, gameId)).status === 'HUNTING'; step++) {
    await playStep(byId, pages[0].request, gameId)
  }
  // 先讓甲打完行動回合，乙手上才有牌、輪到乙
  await playStep(byId, pages[0].request, gameId)
  const before = await fetchRoom(pages[0].request, gameId)
  expect(before.status).toBe('ACTION')
  expect(before.playerIds[before.currentPlayerIndex]).toBe(guestId)
  await shot(guest, 'reconnect-before')

  await guest.reload()
  await expect(guest.getByTestId('action-phase')).toBeVisible()
  const me = before.players[guestId]
  for (const id of me.hand ?? []) await expect(guest.getByTestId(`hand-card-${id}`)).toBeVisible()
  await expect(guest.locator('[data-testid^="hand-card-"]')).toHaveCount((me.hand ?? []).length)
  // 場地區同時列出場上的牌與本回合剛拿到的牌
  const onTable = [...(me.field ?? []), ...(me.currentDrawnCards ?? [])]
  for (const id of onTable) await expect(guest.getByTestId(`player-field-${guestId}`).getByTestId(`card-compact-${id}`)).toBeVisible()
  await expect(guest.getByTestId(`player-field-${guestId}`).locator('[data-testid^="card-compact-"]')).toHaveCount(onTable.length)
  await expect(guest.getByTitle('結束你的回合')).toBeEnabled()
  await shot(guest, 'reconnect-after')

  for (let step = 0; step < 20 && (await fetchRoom(pages[0].request, gameId)).currentRound === 1; step++) {
    await playStep(byId, pages[0].request, gameId)
  }
  expect((await fetchRoom(pages[0].request, gameId)).currentRound).toBe(2)
  await Promise.all(pages.map(page => page.context().close()))
})

test('EXP-1 擴充版兩人只靠畫面打完：每回合選神器，第 10 回合或 80 分結束，結束畫面對得上資料庫', async ({ browser }) => {
  test.setTimeout(1_200_000)
  const pages = await startGame(browser, { expansion: true })
  const { gameId, byId, room: first } = await playersById(pages)
  expect(first.isExpansionMode).toBe(true)
  await shot(pages[0], 'exp-artifact-selection')
  let summoned = 0
  const artifacts: string[] = []

  for (let step = 0; step < 400; step++) {
    const result = await playStep(byId, pages[0].request, gameId)
    if (result.room.status === 'ENDED') break
    summoned += result.summoned
    if (result.artifactId) artifacts.push(result.artifactId)
    if (result.room.status === 'ACTION' && result.room.currentRound === 5) await shot(pages[0], 'exp-round-5-action')
  }

  const room = await fetchRoom(pages[0].request, gameId)
  expect(room.status).toBe('ENDED')
  const topScore = Math.max(...room.playerIds.map(id => room.players[id].score))
  expect(room.currentRound === 10 || topScore >= 80).toBe(true)
  expect(summoned).toBeGreaterThan(0)
  const recorded = room.playerIds.flatMap(id => Object.values(room.artifactSelections?.[id] ?? {})).filter(Boolean)
  expect(artifacts.length).toBeGreaterThanOrEqual(room.playerIds.length)
  expect(recorded).toHaveLength(artifacts.length)
  await expectFinalStandings(pages, room)
  await shot(pages[0], 'exp-game-over')
  console.info('EXP-1', JSON.stringify({ summoned, round: room.currentRound, scores: room.playerIds.map(id => room.players[id].score) }))
  await Promise.all(pages.map(page => page.context().close()))
})
