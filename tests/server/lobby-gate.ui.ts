/** 入口只認遊戲王大廳登入：未登入擋在首頁，登入後以大廳暱稱遊玩，登出後回到未登入。 */
import { expect, test } from '@playwright/test'
import { openPlayer, shot, TEST_LOBBY_ORIGIN } from './ui-helpers'

const ENTRY_BUTTONS = ['single-player-btn', 'multiplayer-online-btn', 'create-game-btn', 'join-game-btn']

test('GATE-1 未登入大廳：首頁入口停用，直接開遊戲路徑導回首頁', async ({ browser }) => {
  const page = await openPlayer(browser)
  await page.goto('')
  await expect(page.getByTestId('lobby-account-panel')).toHaveAttribute('data-status', 'signed-out')
  for (const id of ENTRY_BUTTONS) await expect(page.getByTestId(id)).toBeDisabled()
  await shot(page, 'gate-signed-out')

  for (const path of ['multiplayer', 'play', 'game', 'multiplayer/any-room']) {
    await page.goto(path)
    await expect(page).toHaveURL(/\/the-vale-of-eternity\/?$/)
    await expect(page.getByTestId('lobby-account-panel')).toHaveAttribute('data-status', 'signed-out')
  }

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
