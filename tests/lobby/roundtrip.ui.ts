/**
 * 大廳帳號端對端實測：測試大廳（fakeLobby.mjs）＋ Firebase emulator（規則模式＋lobbyLogin）＋真實畫面。
 * 截圖與 roundtrip.json 寫到 SCREENSHOT_DIR。
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { expect, test, type Browser, type Page } from '@playwright/test'
import { expectFinalStandings, fetchRoom, gameIdOf, openPlayer, playStep, type LiveRoom } from '../emulator/ui-helpers'
import { GAME_BASE, LOBBY_ORIGIN, SCREENSHOT_DIR } from './lobbyTarget'

const PROJECT = 'demo-voe'
const NAMESPACE = `${PROJECT}-default-rtdb`
const RTDB = `http://${process.env.FIREBASE_DATABASE_EMULATOR_HOST}`
const AUTH = `http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}`
const FUNCTIONS = `http://127.0.0.1:5001/${PROJECT}/asia-southeast1`
const RUN = Date.now().toString(36)
const PASSWORD = 'vale-lobby-2026'

interface Account {
  name: string
  email: string
}

const account = (name: string, tag: string): Account => ({ name, email: `${tag}-${RUN}@example.test` })
const evidence: Record<string, unknown> = { run: RUN, lobby: LOBBY_ORIGIN, checks: {} }
const checks = evidence.checks as Record<string, unknown>

mkdirSync(SCREENSHOT_DIR, { recursive: true })

async function shot(page: Page, name: string): Promise<void> {
  await page.waitForTimeout(300)
  await page.screenshot({ path: `${SCREENSHOT_DIR}/${name}.png` })
}

const panel = (page: Page) => page.getByTestId('lobby-account-panel')

/** 大廳登入頁註冊；大廳只導回同源或 *.yanchen.app，所以本機會停在大廳首頁，之後自行回到遊戲。 */
async function registerOnLobby(page: Page, user: Account, shotName?: string): Promise<void> {
  await expect(page).toHaveURL(/\/login\.html/)
  await page.locator('#tab-register').click()
  const form = page.locator('#form-register')
  await form.locator('input[name=name]').fill(user.name)
  await form.locator('input[name=email]').fill(user.email)
  await form.locator('input[name=password]').fill(PASSWORD)
  if (shotName) await shot(page, shotName)
  await form.locator('button[type=submit]').click()
  await page.waitForURL(url => !url.pathname.startsWith('/login'))
}

/** 新玩家：首頁按「登入遊戲王大廳」→ 大廳註冊 → 回遊戲首頁。 */
async function newLobbyPlayer(browser: Browser, user: Account, shots?: { before: string; form: string }): Promise<Page> {
  const page = await openPlayer(browser)
  await page.goto('')
  await expect(panel(page)).toHaveAttribute('data-status', 'signed-out')
  if (shots) await shot(page, shots.before)
  await page.getByTestId('lobby-login-button').click()
  await registerOnLobby(page, user, shots?.form)
  await page.goto(GAME_BASE)
  return page
}

async function enterWithLobby(page: Page, user: Account): Promise<void> {
  await expect(panel(page)).toHaveAttribute('data-status', 'signed-in')
  const enter = page.getByTestId('lobby-enter-button')
  await expect(enter).toHaveText(`以大廳帳號「${user.name}」進入`)
  await enter.click()
  // 第一次呼叫 lobbyLogin 時 functions emulator 要冷啟動
  await expect(panel(page)).toHaveAttribute('data-status', 'lobby-player', { timeout: 60_000 })
  await expect(page.getByTestId('lobby-player-name')).toHaveText(user.name)
}

/** 從遊戲頁面用瀏覽器的大廳 cookie 讀大廳 API（跟遊戲 SDK 一樣走 CORS + credentials）。 */
const lobbyGet = (page: Page, path: string) =>
  page.evaluate(async url => {
    const response = await fetch(url, { credentials: 'include' })
    return { status: response.status, body: await response.json() }
  }, `${LOBBY_ORIGIN}${path}`)

interface CallableBody {
  result?: { token: string; uid: string; name: string }
  error?: { message: string; status: string }
}

async function callable(name: string, data: unknown): Promise<{ status: number; body: CallableBody }> {
  const response = await fetch(`${FUNCTIONS}/${name}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ data }),
  })
  return { status: response.status, body: await response.json() }
}

/** 拿這個瀏覽器的大廳票證，走與遊戲相同的 lobbyLogin → signInWithCustomToken，取得同一個 uid 的 ID token。 */
async function lobbyIdToken(page: Page): Promise<{ uid: string; idToken: string }> {
  const { status, body } = await lobbyGet(page, '/api/ticket?aud=vale')
  expect(status).toBe(200)
  const login = await callable('lobbyLogin', { ticket: body.ticket })
  expect(login.status).toBe(200)
  const response = await fetch(`${AUTH}/identitytoolkit.googleapis.com/v1/accounts:signInWithCustomToken?key=demo-key`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ token: login.body.result!.token, returnSecureToken: true }),
  })
  const { idToken } = (await response.json()) as { idToken: string }
  return { uid: login.body.result!.uid, idToken }
}

/** 以玩家 ID token 走資料庫規則寫入。 */
async function rtdbPut(path: string, idToken: string, value: unknown): Promise<number> {
  const response = await fetch(`${RTDB}/${path}.json?ns=${NAMESPACE}&auth=${idToken}`, { method: 'PUT', body: JSON.stringify(value) })
  return response.status
}

const errorMessage = (body: CallableBody): string => body.error?.message ?? ''

test('LOBBY-UI 大廳帳號：登入、兩人完整對局、身分權限、錯票、登出', async ({ browser }) => {
  const ming = account('阿明', 'ming')
  const mei = account('小美', 'mei')
  const hua = account('小華', 'hua')

  // 1. 未登入 → 大廳註冊 → 以大廳帳號進入
  const host = await newLobbyPlayer(browser, ming, { before: '01-panel-signed-out', form: '02-lobby-register' })
  await expect(panel(host)).toHaveAttribute('data-status', 'signed-in')
  await shot(host, '03-panel-signed-in')
  await enterWithLobby(host, ming)
  await shot(host, '04-entered-as-lobby')
  const mingSession = await lobbyGet(host, '/api/session')
  expect(mingSession.body.user.name).toBe(ming.name)

  await host.reload()
  await expect(panel(host)).toHaveAttribute('data-status', 'lobby-player')
  await expect(host.getByTestId('lobby-player-name')).toHaveText(ming.name)
  await shot(host, '05-reload-keeps-lobby-player')
  checks.reloadKeepsLobbyPlayer = true

  const guest = await newLobbyPlayer(browser, mei)
  await enterWithLobby(guest, mei)
  const meiSession = await lobbyGet(guest, '/api/session')

  // 2. 建房與加入：名稱固定為大廳暱稱
  await host.goto('multiplayer')
  await host.getByRole('button', { name: '建立遊戲房間' }).click()
  const hostName = host.getByPlaceholder('請輸入您的名字')
  await expect(hostName).toHaveValue(ming.name)
  await expect(hostName).toHaveAttribute('readonly', '')
  await host.getByRole('button', { name: '2 人', exact: true }).click()
  await host.getByRole('button', { name: '基礎版' }).click()
  await shot(host, '06-create-room-name-locked')
  await host.getByRole('button', { name: /^(建立|創建)/ }).last().click()
  await expect(host.getByTestId('waiting-room')).toBeVisible()
  const roomCode = (await host.getByTestId('waiting-room').innerText()).match(/\d{6}/)![0]

  await guest.goto('multiplayer')
  await guest.getByRole('button', { name: '加入遊戲房間' }).click()
  const guestName = guest.getByPlaceholder('請輸入您的名字')
  await expect(guestName).toHaveValue(mei.name)
  await expect(guestName).toHaveAttribute('readonly', '')
  await guest.getByPlaceholder('請輸入 6 位數房間代碼').fill(roomCode)
  await shot(guest, '07-join-room-name-locked')
  await guest.getByRole('button', { name: /^加入/ }).last().click()
  await expect(host.getByTestId('waiting-player-1')).toContainText(mei.name)
  await shot(host, '08-waiting-room')
  await host.getByTestId('start-game-btn').click()
  for (const page of [host, guest]) await expect(page.getByTestId('hunting-phase')).toBeVisible()
  await shot(host, '09-game-started')

  const gameId = gameIdOf(host)
  const started = await fetchRoom(host.request, gameId)
  const mingUid = `lobby-${mingSession.body.user.id}`
  const meiUid = `lobby-${meiSession.body.user.id}`
  expect(started.playerIds).toEqual([mingUid, meiUid])
  expect(started.players[mingUid].name).toBe(ming.name)
  expect(started.players[meiUid].name).toBe(mei.name)
  evidence.game = { gameId, roomCode, playerIds: started.playerIds, names: [ming.name, mei.name] }

  // 3. 身分與權限：大廳帳號的名稱改不了，也不能改別人的
  const mingToken = await lobbyIdToken(host)
  expect(mingToken.uid).toBe(mingUid)
  // 對照：同一個 token 是房間成員，讀得到自己的名稱；之後的 401 才是規則拒絕而非 token 無效
  const ownName = await fetch(`${RTDB}/games/${gameId}/players/${mingUid}/name.json?ns=${NAMESPACE}&auth=${mingToken.idToken}`)
  expect(ownName.status).toBe(200)
  expect(await ownName.json()).toBe(ming.name)
  checks.memberReadStatus = ownName.status
  const renameSelf = await rtdbPut(`games/${gameId}/players/${mingUid}/name`, mingToken.idToken, '管理員')
  const renameOther = await rtdbPut(`games/${gameId}/players/${meiUid}/name`, mingToken.idToken, '冒名')
  expect(renameSelf).toBe(401)
  expect(renameOther).toBe(401)
  checks.renameSelfStatus = renameSelf
  checks.renameOtherStatus = renameOther

  // 4. 完整對局：每一步由輪到的玩家在自己的畫面操作
  const byId: Record<string, Page> = { [mingUid]: host, [meiUid]: guest }
  let room: LiveRoom = started
  let steps = 0
  let actionShot = false
  for (; steps < 400 && room.status !== 'ENDED'; steps++) {
    await playStep(byId, host.request, gameId)
    room = await fetchRoom(host.request, gameId)
    if (!actionShot && room.status === 'ACTION') {
      await shot(host, '10-action-phase')
      actionShot = true
    }
  }
  expect(room.status).toBe('ENDED')
  await expectFinalStandings([host, guest], room)
  await shot(host, '11-final-host')
  await shot(guest, '12-final-guest')
  evidence.final = {
    steps,
    rounds: room.currentRound,
    scores: Object.fromEntries(room.playerIds.map(id => [room.players[id].name, room.players[id].score])),
  }

  // 5. 錯票：lobbyLogin 一律拒絕，訊息說明原因
  const valid = (await lobbyGet(host, '/api/ticket?aud=vale')).body.ticket as string
  const chess = (await lobbyGet(host, '/api/ticket?aud=chess')).body.ticket as string
  const [head, body, signature] = valid.split('.')
  const forged = Buffer.from(JSON.stringify({ ...JSON.parse(Buffer.from(body, 'base64url').toString()), sub: mingSession.body.user.id.replace(/.$/, 'x') })).toString('base64url')
  const badTickets: Record<string, unknown> = {
    missing: {},
    garbage: { ticket: 'not-a-ticket' },
    tampered: { ticket: `${head}.${forged}.${signature}` },
    wrongAudience: { ticket: chess },
    unknownKey: { ticket: `${Buffer.from(JSON.stringify({ alg: 'ES256', kid: 'nope' })).toString('base64url')}.${body}.${signature}` },
  }
  const expected: Record<string, string> = {
    missing: '缺少大廳票證',
    garbage: '票證格式錯誤',
    tampered: '票證簽章無效',
    wrongAudience: '票證不是給這款遊戲的',
    unknownKey: '找不到對應的大廳公鑰',
  }
  const badResults: Record<string, unknown> = {}
  for (const [name, data] of Object.entries(badTickets)) {
    const result = await callable('lobbyLogin', data)
    expect(result.status, name).toBe(401)
    expect(errorMessage(result.body), name).toBe(expected[name])
    badResults[name] = { status: result.status, message: errorMessage(result.body) }
  }
  checks.badTickets = badResults

  // 錯票在畫面上：大廳回傳被竄改的票證時顯示錯誤，換回正確票證後可正常進入
  const third = await newLobbyPlayer(browser, hua)
  await expect(panel(third)).toHaveAttribute('data-status', 'signed-in')
  await third.context().route(`${LOBBY_ORIGIN}/api/ticket?aud=vale`, async route => {
    const response = await route.fetch()
    const json = (await response.json()) as { ticket: string }
    const [h, b, s] = json.ticket.split('.')
    const flipped = `${s.slice(0, -2)}${s.endsWith('AA') ? 'BB' : 'AA'}`
    await route.fulfill({ response, json: { ...json, ticket: `${h}.${b}.${flipped}` } })
  })
  await third.getByTestId('lobby-enter-button').click()
  await expect(third.getByTestId('lobby-error')).toHaveText('票證簽章無效', { timeout: 60_000 })
  await expect(panel(third)).toHaveAttribute('data-status', 'signed-in')
  await shot(third, '13-bad-ticket-error')
  await third.context().unroute(`${LOBBY_ORIGIN}/api/ticket?aud=vale`)
  await enterWithLobby(third, hua)
  await expect(third.getByTestId('lobby-error')).toHaveCount(0)
  await shot(third, '14-retry-after-bad-ticket')
  checks.uiBadTicket = '票證簽章無效'

  // 6. 登出：遊戲回到未登入，大廳 session 也清掉；重新整理後不會自動回到大廳玩家
  await host.goto('')
  await expect(panel(host)).toHaveAttribute('data-status', 'lobby-player')
  await shot(host, '15-before-logout')
  await host.getByTestId('lobby-logout-button').click()
  await expect(panel(host)).toHaveAttribute('data-status', 'signed-out')
  await shot(host, '16-after-logout')
  const afterLogout = await lobbyGet(host, '/api/session')
  expect(afterLogout.body.user).toBeNull()
  await host.reload()
  await expect(panel(host)).toHaveAttribute('data-status', 'signed-out')
  await shot(host, '17-reload-after-logout')
  checks.logoutSession = afterLogout.body
  // 其他玩家不受影響
  await guest.goto('')
  await expect(panel(guest)).toHaveAttribute('data-status', 'lobby-player')
  checks.otherPlayerStillSignedIn = true

  writeFileSync(`${SCREENSHOT_DIR}/roundtrip.json`, `${JSON.stringify(evidence, null, 2)}\n`)
})
