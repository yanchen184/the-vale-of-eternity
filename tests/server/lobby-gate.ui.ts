/** 入口只認遊戲王大廳登入：未登入的遊戲頁留在原網址提示登入，登入後以大廳暱稱遊玩並可從網址接回對局，登出後回到未登入。 */
import { expect, test } from '@playwright/test'
import { gameIdOf, lobbyEmailOf, loginOnTestLobby, openPlayer, shot, startGame, TEST_LOBBY_ORIGIN } from './ui-helpers'

const ENTRY_BUTTONS = ['single-player-btn', 'multiplayer-online-btn', 'create-game-btn', 'join-game-btn']

test('GATE-1 未登入大廳：首頁入口停用，直接開遊戲路徑留在原網址顯示登入提示', async ({ browser }) => {
  const page = await openPlayer(browser)
  await page.goto('')
  await expect(page.getByTestId('lobby-account-panel')).toHaveAttribute('data-status', 'signed-out')
  for (const id of ENTRY_BUTTONS) await expect(page.getByTestId(id)).toBeDisabled()
  await shot(page, 'gate-signed-out')

  for (const path of ['multiplayer', 'play', 'game', 'multiplayer/any-room']) {
    await page.goto(path)
    await expect(page).toHaveURL(new RegExp(`/the-vale-of-eternity/${path}$`))
    await expect(page.getByTestId('lobby-gate')).toHaveAttribute('data-status', 'denied')
  }
  await shot(page, 'gate-deep-link-denied')
  await page.getByTestId('lobby-gate-login').click()
  await expect(page).toHaveURL(new RegExp(`^${TEST_LOBBY_ORIGIN}/login\\.html\\?return=.*multiplayer%2Fany-room`))
  await page.goto('multiplayer')
  await page.getByTestId('lobby-gate-home').click()
  await expect(page.getByTestId('lobby-account-panel')).toHaveAttribute('data-status', 'signed-out')

  await page.getByTestId('lobby-login-button').click()
  await expect(page).toHaveURL(new RegExp(`^${TEST_LOBBY_ORIGIN}/login\\.html\\?return=`))
  await page.context().close()
})

test('GATE-2 已登入大廳：顯示暱稱、入口可用；登出後回到未登入', async ({ browser }) => {
  const page = await openPlayer(browser, { lobbyName: '甲' })
  await page.goto('')
  await expect(page.getByTestId('lobby-account-panel')).toHaveAttribute('data-status', 'signed-in')
  await expect(page.getByTestId('lobby-player-name')).toHaveText('甲')
  for (const id of ENTRY_BUTTONS) await expect(page.getByTestId(id)).toBeEnabled()

  await page.goto('multiplayer')
  await expect(page).toHaveURL(/\/multiplayer$/)
  await page.goto('')

  await page.getByTestId('lobby-logout-button').click()
  await expect(page.getByTestId('lobby-account-panel')).toHaveAttribute('data-status', 'signed-out')
  await page.reload()
  await expect(page.getByTestId('lobby-account-panel')).toHaveAttribute('data-status', 'signed-out')
  for (const id of ENTRY_BUTTONS) await expect(page.getByTestId(id)).toBeDisabled()
  await page.context().close()
})

test('GATE-3 新瀏覽器直接開對局網址：先提示登入，登入同一大廳帳號後接回同一局', async ({ browser }) => {
  const [host, guest] = await startGame(browser)
  const gameId = gameIdOf(guest)
  const fresh = await openPlayer(browser)

  await fresh.goto(`multiplayer/${gameId}`)
  await expect(fresh.getByTestId('lobby-gate')).toHaveAttribute('data-status', 'denied')
  await fresh.getByTestId('lobby-gate-login').click()
  await expect(fresh).toHaveURL(new RegExp(`return=.*multiplayer%2F${gameId}`))

  await loginOnTestLobby(fresh.context().request, lobbyEmailOf(guest))
  await fresh.goto(`${new URL(host.url()).origin}/the-vale-of-eternity/multiplayer/${gameId}`)
  await expect(fresh.getByTestId('hunting-phase')).toBeVisible()
  await expect(fresh).toHaveURL(new RegExp(`/multiplayer/${gameId}$`))
  await shot(fresh, 'gate-deep-link-resumed')

  const outsider = await openPlayer(browser, { lobbyName: '丙' })
  await outsider.goto(`multiplayer/${gameId}`)
  await expect(outsider.getByTestId('multiplayer-not-member')).toBeVisible()

  for (const page of [host, guest, fresh, outsider]) await page.context().close()
})
