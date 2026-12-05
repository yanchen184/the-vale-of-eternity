/** 真實畫面的現況流程：資料庫為本機 emulator，非本機的連線一律擋下。 */
import { expect, test, type APIRequestContext, type Browser, type Page } from '@playwright/test'

interface Viewport {
  width: number
  height: number
}

interface Room {
  playerIds: string[]
  cards: Record<string, unknown>
}

const isLocal = (url: string | URL): boolean => ['127.0.0.1', 'localhost'].includes(new URL(url).hostname)

async function openPlayer(browser: Browser, viewport?: Viewport): Promise<Page> {
  // 結算待處理牌的呼吸動畫無限縮放，Playwright 會一直判定元素不穩定而點不下去；減少動態時動畫只跑一次。
  const context = await browser.newContext({
    reducedMotion: 'reduce',
    ...(viewport ? { viewport, hasTouch: true, isMobile: true } : {}),
  })
  await context.route(url => /^https?:$/.test(url.protocol) && !isLocal(url), route => route.abort())
  await context.routeWebSocket(url => !isLocal(url), socket => socket.close())
  return context.newPage()
}

const shot = (page: Page, name: string): Promise<Buffer> =>
  page.screenshot({ path: test.info().outputPath(`${name}.png`) })

/** 讓每位玩家本回合拿到固定的牌：一張拿來賣，一張拿來召喚。 */
async function dealFixedCards(request: APIRequestContext, gameId: string): Promise<void> {
  const url = `http://${process.env.FIREBASE_DATABASE_EMULATOR_HOST}/games/${gameId}.json?ns=demo-voe`
  const room = (await (await request.get(url)).json()) as Room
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
  expect((await request.patch(url, { data: values })).ok()).toBe(true)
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

/** 甲建房、乙加入、甲開始遊戲。 */
async function startTwoPlayerGame(browser: Browser, viewport?: Viewport): Promise<[Page, Page]> {
  const [host, guest] = [await openPlayer(browser, viewport), await openPlayer(browser, viewport)]
  await host.goto('multiplayer')
  await host.getByRole('button', { name: '建立遊戲房間' }).click()
  await host.getByPlaceholder('請輸入您的名字').fill('甲')
  await host.getByRole('button', { name: '基礎版' }).click()
  await shot(host, '1-create')
  await host.getByRole('button', { name: /^(建立|創建)/ }).last().click()
  await expect(host.getByTestId('waiting-room')).toBeVisible()
  const roomCode = (await host.getByTestId('waiting-room').innerText()).match(/\d{6}/)![0]

  await guest.goto('multiplayer')
  await guest.getByRole('button', { name: '加入遊戲房間' }).click()
  await guest.getByPlaceholder('請輸入您的名字').fill('乙')
  await guest.getByPlaceholder('請輸入 6 位數房間代碼').fill(roomCode)
  await guest.getByRole('button', { name: /^加入/ }).last().click()
  await expect(host.getByTestId('waiting-player-1')).toContainText('乙')
  await shot(host, '2-waiting')
  await host.getByTestId('start-game-btn').click()
  return [host, guest]
}

/** 兩人從建房打到第 1 回合結算，每人場上一張牌。 */
async function playToResolution(browser: Browser, viewport?: Viewport): Promise<[Page, Page]> {
  const [host, guest] = await startTwoPlayerGame(browser, viewport)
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
  await dealFixedCards(host.request, host.url().split('/').pop()!)
  for (const page of [host, guest]) {
    await sellAndSummon(page)
    await shot(page, `3-action-${page === host ? 'host' : 'guest'}`)
    await page.getByTitle('結束你的回合').click()
  }
  await expect(host.getByTestId('finish-resolution-btn')).toBeVisible()
  await shot(host, '4-resolution')
  return [host, guest]
}

test('UI-1 單人：從首頁進入，建立一人房間並進入選牌', async ({ browser }) => {
  const page = await openPlayer(browser)
  await page.goto('')
  await page.getByText('單人遊戲', { exact: true }).click()
  await page.getByTestId('player-name-input').fill('甲')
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

interface LiveRoom {
  status: 'HUNTING' | 'ACTION' | 'RESOLUTION' | 'ENDED'
  currentRound: number
  playerIds: string[]
  currentPlayerIndex: number
  huntingPhase?: { currentPlayerIndex: number }
  passedPlayerIds?: string[]
  players: Record<string, { name: string; score: number; field?: string[]; hand?: string[]; stones?: Record<string, number> }>
  cards: Record<string, { cost: number }>
  resolutionState?: { pendingCards?: Record<string, string[]>; processedCards?: Record<string, string[]> }
}

const roomUrl = (gameId: string) =>
  `http://${process.env.FIREBASE_DATABASE_EMULATOR_HOST}/games/${gameId}.json?ns=demo-voe`

const fetchRoom = async (request: APIRequestContext, gameId: string): Promise<LiveRoom> =>
  (await (await request.get(roomUrl(gameId))).json()) as LiveRoom

/** 輪次狀態；變了代表剛才的確認、結束回合或完成結算生效。 */
const turnKey = (room: LiveRoom): string =>
  JSON.stringify([room.status, room.currentRound, room.currentPlayerIndex, room.huntingPhase?.currentPlayerIndex, room.passedPlayerIds])

async function turnChanged(request: APIRequestContext, gameId: string, before: string, timeout = 4000): Promise<boolean> {
  const deadline = Date.now() + timeout
  while (Date.now() < deadline) {
    if (turnKey(await fetchRoom(request, gameId)) !== before) return true
    await new Promise(resolve => setTimeout(resolve, 250))
  }
  return false
}

async function closeScoreModal(page: Page): Promise<void> {
  const close = page.getByTestId('modal-close-button')
  if (await close.first().isVisible()) await close.first().click()
}

async function huntTurn(page: Page, request: APIRequestContext, gameId: string, before: string): Promise<void> {
  const free = page.locator('[data-testid^="hunting-card-"]:not(:has([data-testid^="card-marker-"]))')
  const confirm = page.getByRole('button', { name: /確認選擇/ })
  await free.first().click()
  await confirm.click()
  if (await turnChanged(request, gameId, before)) return
  await free.first().click()
  await confirm.click()
}

const coinValue = (stones: Record<string, number> = {}): number =>
  (stones.ONE ?? 0) + 3 * (stones.THREE ?? 0) + 6 * (stones.SIX ?? 0)

/** 賣第一張剛拿的牌，超過石頭上限先丟石頭，其餘加入手牌；付得起就召喚一張；最後結束回合。 */
async function actionTurn(page: Page, request: APIRequestContext, gameId: string, playerId: string): Promise<number> {
  const area = page.getByTestId('players-field-area')
  const sell = area.getByTitle(/^賣掉換/)
  const toHand = area.getByTitle('加入手牌')
  if (await sell.count()) {
    const count = await sell.count()
    await sell.first().click()
    await expect(sell).toHaveCount(count - 1)
  }
  await discardExcess(page)
  while (await toHand.count()) {
    const count = await toHand.count()
    await toHand.first().click()
    await expect(toHand).toHaveCount(count - 1)
  }
  let summoned = 0
  const room = await fetchRoom(request, gameId)
  const me = room.players[playerId]
  const affordable = (me.hand ?? []).find(id => room.cards[id].cost <= coinValue(me.stones))
  if (affordable && (me.field?.length ?? 0) < room.currentRound) {
    await page.locator(`[data-testid="hand-card-${affordable}"]`).click()
    await page.getByRole('button', { name: /召喚/ }).click()
    await expect.poll(async () => (await fetchRoom(request, gameId)).players[playerId].field ?? []).toContain(affordable)
    summoned = 1
    await closeScoreModal(page)
  }
  await discardExcess(page)
  await page.getByTitle('結束你的回合').click()
  return summoned
}

async function discardExcess(page: Page): Promise<void> {
  const discard = page.locator('[data-testid^="discard-stone-"]')
  while (await discard.count()) {
    await discard.first().click()
    await page.waitForTimeout(300)
  }
}

async function resolutionTurn(page: Page, request: APIRequestContext, gameId: string, playerId: string): Promise<void> {
  const room = await fetchRoom(request, gameId)
  const processed = new Set(room.resolutionState?.processedCards?.[playerId] ?? [])
  for (const id of room.resolutionState?.pendingCards?.[playerId] ?? []) {
    if (processed.has(id)) continue
    await page.getByTestId(`player-field-${playerId}`).getByTestId(`card-compact-${id}`).click()
    await page.getByTestId('resolution-confirm-button').click()
    await closeScoreModal(page)
  }
  await discardExcess(page)
  await page.getByTestId('finish-resolution-btn').click()
}

test('UI-7 兩人只靠畫面打完 10 回合，結束畫面的名次與分數對得上資料庫', async ({ browser }) => {
  test.setTimeout(900_000)
  const [host, guest] = await startTwoPlayerGame(browser)
  await expect(host.getByTestId('hunting-phase')).toBeVisible()
  const gameId = host.url().split('/').pop()!
  const { playerIds } = await fetchRoom(host.request, gameId)
  const pages: Record<string, Page> = { [playerIds[0]]: host, [playerIds[1]]: guest }
  let summoned = 0

  for (let step = 0; step < 300; step++) {
    const room = await fetchRoom(host.request, gameId)
    if (room.status === 'ENDED') break
    const before = turnKey(room)
    const index = room.status === 'HUNTING' ? room.huntingPhase!.currentPlayerIndex : room.currentPlayerIndex
    const playerId = room.playerIds[index]
    const page = pages[playerId]
    await closeScoreModal(page)
    if (room.status === 'HUNTING') await huntTurn(page, host.request, gameId, before)
    if (room.status === 'ACTION') summoned += await actionTurn(page, host.request, gameId, playerId)
    if (room.status === 'RESOLUTION') {
      if (room.currentRound === 5) await shot(page, 'full-round-5-resolution')
      await resolutionTurn(page, host.request, gameId, playerId)
    }
    expect(await turnChanged(host.request, gameId, before, 15_000)).toBe(true)
  }

  const room = await fetchRoom(host.request, gameId)
  expect(room.status).toBe('ENDED')
  const topScore = Math.max(...playerIds.map(id => room.players[id].score))
  expect(room.currentRound === 10 || topScore >= 60).toBe(true)
  expect(summoned).toBeGreaterThan(0)
  const ordered = [...playerIds].sort((a, b) =>
    room.players[b].score - room.players[a].score ||
    (room.players[b].field?.length ?? 0) - (room.players[a].field?.length ?? 0))
  for (const page of [host, guest]) {
    await expect(page.getByRole('heading', { name: '遊戲結束' })).toBeVisible()
    for (const playerId of playerIds) {
      const row = page.getByTestId(`final-standing-${playerId}`)
      await expect(row.getByTestId('final-score')).toHaveText(String(room.players[playerId].score))
      await expect(row).toContainText(room.players[playerId].name)
    }
    const top = page.getByTestId(`final-standing-${ordered[0]}`)
    await expect(top.getByTestId('final-rank')).toHaveText('1')
  }
  await shot(host, 'full-game-over')
  console.info('UI-7', JSON.stringify({ summoned, scores: playerIds.map(id => room.players[id].score) }))
  await Promise.all([host.context().close(), guest.context().close()])
})

test('UI-3 缺口：首頁「創建遊戲」建房後回到首頁，進不了房間', async ({ browser }) => {
  const page = await openPlayer(browser)
  await page.goto('')
  await page.getByTestId('create-game-btn').click()
  await page.getByTestId('player-name-input').fill('甲')
  await page.getByRole('button', { name: '創建', exact: true }).click()
  await expect(page.getByText(/房間已創建/)).toBeVisible()
  await expect(page).toHaveURL(/the-vale-of-eternity\/?$/)
  await expect(page.getByTestId('create-game-btn')).toBeVisible()
  await shot(page, 'home-create')
  await page.context().close()
})

test('UI-4 場上沒牌時結束回合，正常進結算再進第 2 回合', async ({ browser }) => {
  const page = await openPlayer(browser)
  await page.goto('play')
  await page.getByTestId('player-name-input').fill('甲')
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
