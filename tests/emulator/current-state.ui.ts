/** 真實畫面的現況流程：資料庫為本機 emulator，非本機的連線一律擋下。 */
import { expect, test, type APIRequestContext, type Browser, type Page } from '@playwright/test'

interface Room {
  playerIds: string[]
  cards: Record<string, unknown>
}

const isLocal = (url: string | URL): boolean => ['127.0.0.1', 'localhost'].includes(new URL(url).hostname)

async function openPlayer(browser: Browser): Promise<Page> {
  const context = await browser.newContext()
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

/** 兩人從建房打到第 1 回合結算，每人場上一張牌。 */
async function playToResolution(browser: Browser): Promise<[Page, Page]> {
  const [host, guest] = [await openPlayer(browser), await openPlayer(browser)]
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

test('UI-5 缺口：1440×900 與 1920×1080 點不到「完成結算」，只能按頂端「回合結束」', async ({ browser }) => {
  const [host, guest] = await playToResolution(browser)
  const finish = host.getByTestId('finish-resolution-btn')
  for (const viewport of [{ width: 1440, height: 900 }, { width: 1920, height: 1080 }]) {
    await host.setViewportSize(viewport)
    for (const mode of ['standard', 'minimized']) {
      await host.getByTestId(`view-mode-${mode}`).click()
      await expect(finish.click({ trial: true, timeout: 2000 })).rejects.toThrow(/intercepts pointer events/)
    }
  }
  await shot(host, 'covered')
  for (const page of [host, guest]) await page.getByTitle('結束你的回合').click()
  await expect(host.getByText('第 2 回合').first()).toBeVisible()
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
