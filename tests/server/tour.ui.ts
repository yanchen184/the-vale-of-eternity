/** 桌機 1440 與手機 390 走完整流程並截圖：首頁 → 建房 → 等待 → 狩獵 → 行動 → 結算 → 結束畫面 → 再來一局的等待房 → 返回大廳，另含登入提示、非本局玩家、連線失敗畫面；每張畫面量點擊目標與橫向溢出。 */
import { writeFileSync } from 'node:fs'
import { expect, test, type Page } from '@playwright/test'
import { expectFinalStandings, fetchRoom, gameIdOf, openPlayer, playStep, roomUrl, shot, startGame, type Viewport } from './ui-helpers'

const VIEWPORTS: Record<string, Viewport> = { desktop: { width: 1440, height: 900 }, mobile: { width: 390, height: 844 } }
const MIN_TARGET = 44

interface Audit {
  screen: string
  overflowX: number
  smallTargets: { text: string; width: number; height: number }[]
}

/** 可見的按鈕與連結中寬或高小於 44px 的，以及頁面橫向超出視窗的寬度。 */
async function audit(page: Page, screen: string): Promise<Audit> {
  const result = await page.evaluate(min => {
    const targets = [...document.querySelectorAll<HTMLElement>('button, a[href], [role="button"], input, select')]
    const smallTargets = targets
      .filter(el => {
        const r = el.getBoundingClientRect()
        const style = getComputedStyle(el)
        return r.width > 0 && r.height > 0 && style.visibility !== 'hidden' && (r.width < min || r.height < min)
      })
      .map(el => {
        const r = el.getBoundingClientRect()
        return { text: (el.innerText || el.getAttribute('aria-label') || el.getAttribute('title') || el.tagName).trim().slice(0, 30), width: Math.round(r.width), height: Math.round(r.height) }
      })
    return { overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth, smallTargets }
  }, MIN_TARGET)
  return { screen, ...result }
}

for (const [name, viewport] of Object.entries(VIEWPORTS)) {
  test(`TOUR-${name} ${viewport.width}px 全流程截圖與點擊目標量測`, async ({ browser }) => {
    test.setTimeout(900_000)
    const audits: Audit[] = []
    const capture = async (page: Page, screen: string) => {
      await shot(page, `${name}-${screen}`)
      audits.push(await audit(page, screen))
    }

    const signedOut = await openPlayer(browser, { viewport })
    await signedOut.goto('multiplayer/any-room')
    await expect(signedOut.getByTestId('lobby-gate')).toHaveAttribute('data-status', 'denied')
    await capture(signedOut, '00-gate-denied')
    await signedOut.context().close()

    const pages = await startGame(browser, { viewport })
    const [host] = pages
    await capture(host, '03-hunting')
    const gameId = gameIdOf(host)
    const first = await fetchRoom(host.request, gameId)
    const byId = Object.fromEntries(first.playerIds.map((id, i) => [id, pages[i]]))
    // 直接把回合數改成第 10 回合，打完這一回合就結束
    expect((await host.request.patch(roomUrl(gameId), { data: { currentRound: 10 } })).ok()).toBe(true)

    const seen = new Set<string>()
    for (let step = 0; step < 80; step++) {
      const room = await fetchRoom(host.request, gameId)
      if (room.status === 'ENDED') break
      const key = room.status === 'ACTION' ? 'ACTION' : room.status === 'RESOLUTION' ? 'RESOLUTION' : ''
      if (key && !seen.has(key)) {
        seen.add(key)
        const actor = byId[room.playerIds[room.currentPlayerIndex]]
        await capture(actor, key === 'ACTION' ? '04-action' : '05-resolution')
      }
      await playStep(byId, host.request, gameId)
    }
    const ended = await fetchRoom(host.request, gameId)
    expect(ended.status).toBe('ENDED')
    await expectFinalStandings(pages, ended)
    await capture(host, '06-game-over')

    // 第二位玩家按「再來一局」開新房；房主的按鈕改成「加入再來一局」，先留在結束畫面
    const guest = pages[1]
    await guest.getByTestId('rematch-btn').click()
    await expect(guest).not.toHaveURL(new RegExp(`${gameId}$`))
    await expect(guest.getByTestId('waiting-room')).toBeVisible()
    await capture(guest, '06b-rematch-waiting')
    const rematchRoom = await fetchRoom(host.request, gameIdOf(guest))
    expect(rematchRoom.status).toBe('WAITING')
    expect(rematchRoom.playerIds).toHaveLength(1)
    await expect(host.getByTestId('rematch-btn')).toHaveText('加入再來一局')

    await host.getByTestId('back-to-lobby-btn').click()
    await expect(host).toHaveURL(/\/multiplayer$/)
    await expect(host.getByRole('button', { name: '建立遊戲房間' })).toBeVisible()
    await capture(host, '07-back-to-lobby')

    const stranger = await openPlayer(browser, { viewport, lobbyName: '路人' })
    await stranger.goto(`multiplayer/${gameId}`)
    await expect(stranger.getByTestId('multiplayer-not-member')).toBeVisible()
    await capture(stranger, '08-not-member')
    await stranger.context().routeWebSocket(() => true, socket => socket.close())
    await stranger.reload()
    await expect(stranger.getByTestId('multiplayer-connect-error')).toBeVisible({ timeout: 30_000 })
    await capture(stranger, '09-connect-error')

    writeFileSync(test.info().outputPath(`${name}-audit.json`), JSON.stringify(audits, null, 2))
    console.info(`TOUR-${name}`, JSON.stringify(audits.map(a => ({ screen: a.screen, overflowX: a.overflowX, small: a.smallTargets.length }))))
    for (const a of audits) {
      expect(a.overflowX, `${a.screen} 橫向溢出`).toBe(0)
      expect(a.smallTargets, `${a.screen} 小於 44px 的點擊目標`).toEqual([])
    }
    await Promise.all([...pages, stranger].map(page => page.context().close()))
  })
}
