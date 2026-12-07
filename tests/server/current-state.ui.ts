/** 真實畫面的現況流程：對局伺服器為本機 wrangler dev，非本機的連線一律擋下。 */
import { expect, test, type APIRequestContext, type Browser, type Page } from '@playwright/test'
import {
  expectFinalStandings,
  fetchRoom,
  gameIdOf,
  openPlayer,
  playStep,
  processNextResolutionCard,
  roomUrl,
  shot,
  startGame,
  type LiveRoom,
  type Viewport,
} from './ui-helpers'

/** 讓每位玩家本回合拿到固定的牌：一張拿來賣，一張拿來召喚。 */
async function dealFixedCards(request: APIRequestContext, gameId: string): Promise<void> {
  const room = await fetchRoom(request, gameId)
  const instance = (cardId: string) => Object.keys(room.cards).find(id => id.startsWith(`${cardId}-`))!
  const values: Record<string, unknown> = {}
  for (const [seat, cardIds] of [['W001', 'E003'], ['A001', 'E004']].entries()) {
    const playerId = room.playerIds[seat]
    values[`players/${playerId}/currentDrawnCards`] = cardIds.map(instance)
    for (const id of cardIds.map(instance)) {
      values[`cards/${id}/ownerId`] = playerId
      values[`cards/${id}/acquiredInRound`] = 1
    }
  }
  expect((await request.patch(roomUrl(gameId), { data: values })).ok()).toBe(true)
}

/** 輪到該玩家時，賣第一張、把第二張放進手牌再召喚。 */
async function sellAndSummon(page: Page): Promise<void> {
  const field = page.getByTestId('players-field-area')
  await field.getByTitle(/^賣掉換/).first().click()
  await expect(field.getByTitle(/^賣掉換/)).toHaveCount(1)
  await field.getByTitle('加入手牌').click()
  await page.locator('[data-testid^="hand-card-"]').first().click()
  await page.getByRole('button', { name: /召喚/ }).click()
  await expect(page.getByText('1 / 1').first()).toBeVisible()
}

/** 兩人從建房打到第 1 回合結算，每人場上一張牌。 */
async function playToResolution(browser: Browser, viewport?: Viewport): Promise<[Page, Page]> {
  const [host, guest] = await startGame(browser, { viewport })
  for (const [page, count] of [[host, 1], [guest, 2], [host, 1]] as const) {
    await expect(page.getByTestId('hunting-phase')).toBeVisible()
    for (let i = 0; i < count; i++) {
      await page.locator('[data-testid^="hunting-card-"]:not(:has([data-testid^="card-marker-"]))').first().click()
      await page.waitForTimeout(500)
    }
    await page.getByRole('button', { name: /確認選擇/ }).click()
    await page.waitForTimeout(800)
  }
  await expect(host.getByTestId('action-phase')).toBeVisible()
  await dealFixedCards(host.request, gameIdOf(host))
  for (const page of [host, guest]) {
    await sellAndSummon(page)
    await shot(page, `3-action-${page === host ? 'host' : 'guest'}`)
    await page.getByTitle('結束你的回合').click()
  }
  await expect(host.getByTestId('finish-resolution-btn')).toBeVisible()
  const gameId = gameIdOf(host)
  const room = await fetchRoom(host.request, gameId)
  const hostId = room.playerIds[room.currentPlayerIndex]
  expect(hostId).toBe(room.playerIds[0])
  for (let i = 0; i < 5 && (await processNextResolutionCard(host, host.request, gameId, hostId)); i++);
  await shot(host, '4-resolution')
  return [host, guest]
}

test('UI-1 單人：從首頁進入，建立一人房間並進入選牌', async ({ browser }) => {
  const page = await openPlayer(browser, { lobbyName: '甲' })
  await page.goto('')
  await page.getByText('單人遊戲', { exact: true }).click()
  await expect(page.getByTestId('player-name-input')).toHaveValue('甲')
  await page.getByTestId('start-game-btn').click()
  await expect(page.getByTestId('hunting-phase')).toBeVisible()
  await expect(page.locator('[data-testid^="hunting-card-"]')).toHaveCount(2)
  await expect(page.getByText('(1 人)')).toBeVisible()
  await shot(page, 'single-player')
  await page.context().close()
})

test('UI-2 兩人：建房、選牌、賣牌、召喚、結算，進入第 2 回合（視窗 2560×1440）', async ({ browser }) => {
  const [host, guest] = await playToResolution(browser)
  for (const page of [host, guest]) {
    await page.setViewportSize({ width: 2560, height: 1440 })
    await page.getByTestId('finish-resolution-btn').click()
  }
  await expect(host.getByText('第 2 回合').first()).toBeVisible()
  await shot(host, '5-round-2')
  await Promise.all([host.context().close(), guest.context().close()])
})

test('UI-5 1440×900 與 1920×1080 的標準、縮小模式都點得到「完成結算」', async ({ browser }) => {
  const [host, guest] = await playToResolution(browser)
  const finish = host.getByTestId('finish-resolution-btn')
  for (const viewport of [{ width: 1440, height: 900 }, { width: 1920, height: 1080 }]) {
    await host.setViewportSize(viewport)
    for (const mode of ['standard', 'minimized']) {
      await host.getByTestId(`view-mode-${mode}`).click()
      await finish.click({ trial: true, timeout: 5000 })
      await shot(host, `finish-${viewport.width}-${mode}`)
    }
  }
  await finish.click()
  await guest.getByTestId('finish-resolution-btn').click()
  await expect(host.getByText('第 2 回合').first()).toBeVisible()
  await Promise.all([host.context().close(), guest.context().close()])
})

test('UI-6 手機 390×844：建房、選牌、賣牌、召喚、結算都點得到，畫面不需橫向捲動', async ({ browser }) => {
  const [host, guest] = await playToResolution(browser, { width: 390, height: 844 })
  for (const page of [host, guest]) {
    const overflow = await page.evaluate(() =>
      ['html', '[data-testid="multiplayer-game"]', '[data-testid="game-header"]'].map(selector => {
        const el = document.querySelector(selector)!
        return el.scrollWidth - el.clientWidth
      }))
    expect(overflow).toEqual([0, 0, 0])
  }
  await shot(host, 'mobile-resolution')
  await host.getByTestId('finish-resolution-btn').click()
  await guest.getByTestId('finish-resolution-btn').click()
  await expect(host.getByText('第 2 回合').first()).toBeVisible()
  await shot(host, 'mobile-round-2')
  await Promise.all([host.context().close(), guest.context().close()])
})

test('UI-7 兩人只靠畫面打完一局（第 10 回合或 60 分結束），結束畫面的名次與分數對得上資料庫', async ({ browser }) => {
  test.setTimeout(900_000)
  const pages = await startGame(browser)
  const gameId = gameIdOf(pages[0])
  const { playerIds } = await fetchRoom(pages[0].request, gameId)
  const byId = Object.fromEntries(playerIds.map((id, i) => [id, pages[i]]))
  let summoned = 0

  for (let step = 0; step < 300; step++) {
    const result = await playStep(byId, pages[0].request, gameId)
    if (result.room.status === 'ENDED') break
    summoned += result.summoned
  }

  const room: LiveRoom = await fetchRoom(pages[0].request, gameId)
  expect(room.status).toBe('ENDED')
  const topScore = Math.max(...playerIds.map(id => room.players[id].score))
  expect(room.currentRound === 10 || topScore >= 60).toBe(true)
  expect(summoned).toBeGreaterThan(0)
  await expectFinalStandings(pages, room)
  await shot(pages[0], 'full-game-over')
  console.info('UI-7', JSON.stringify({ summoned, scores: playerIds.map(id => room.players[id].score) }))
  await Promise.all(pages.map(page => page.context().close()))
})

test('UI-3 首頁「創建遊戲」「加入遊戲」：建房進等待室，第二人以房號加入，開局進選牌', async ({ browser }) => {
  const [host, guest] = await Promise.all([openPlayer(browser, { lobbyName: '甲' }), openPlayer(browser, { lobbyName: '乙' })])
  await host.goto('')
  await host.getByTestId('create-game-btn').click()
  await expect(host.getByTestId('player-name-input')).toHaveValue('甲')
  await host.getByRole('button', { name: '創建', exact: true }).click()
  await expect(host).toHaveURL(/\/multiplayer\/[^/]+$/)
  await expect(host.getByTestId('waiting-room')).toBeVisible()
  const roomCode = (await host.getByTestId('waiting-room').innerText()).match(/\d{6}/)![0]
  await shot(host, 'home-create')

  await guest.goto('')
  await guest.getByTestId('join-game-btn').click()
  await expect(guest.getByTestId('player-name-input')).toHaveValue('乙')
  await guest.getByTestId('room-code-input').fill(roomCode)
  await guest.getByRole('button', { name: '加入', exact: true }).click()
  await expect(guest).toHaveURL(new RegExp(`/multiplayer/${gameIdOf(host)}$`))
  await expect(host.getByTestId('waiting-player-1')).toContainText('乙')

  await host.getByTestId('start-game-btn').click()
  for (const page of [host, guest]) await expect(page.getByTestId('hunting-phase')).toBeVisible()
  const room = await fetchRoom(host.request, gameIdOf(host))
  expect([room.status, room.playerIds.map(id => room.players[id].name)]).toEqual(['HUNTING', ['甲', '乙']])
  await Promise.all([host.context().close(), guest.context().close()])
})

test('UI-4 場上沒牌時結束回合，正常進結算再進第 2 回合', async ({ browser }) => {
  const page = await openPlayer(browser, { lobbyName: '甲' })
  await page.goto('play')
  await expect(page.getByTestId('player-name-input')).toHaveValue('甲')
  await page.getByTestId('start-game-btn').click()
  await expect(page.getByTestId('hunting-phase')).toBeVisible()
  for (let i = 0; i < 2; i++) {
    await page.locator('[data-testid^="hunting-card-"]').nth(i).click()
    await page.waitForTimeout(500)
  }
  await page.getByRole('button', { name: /確認選擇/ }).click()
  await page.getByTitle('結束你的回合').click()
  await expect(page.getByText('結算中').first()).toBeVisible()
  await expect(page.getByText('not iterable')).toHaveCount(0)
  await shot(page, 'empty-field')
  await page.getByTitle('結束你的回合').click()
  await expect(page.getByText('第 2 回合').first()).toBeVisible()
  await page.context().close()
})
