/**
 * 正式站驗收錄影：兩個大廳帳號從遊戲王大廳進永恆山谷，建房、加入、打完 10 回合到結算。
 * 每個玩家一個瀏覽器、各錄一支影片；畫面上的大廳暱稱換成「玩家甲／玩家乙」。
 * 輪到誰由遊戲頁自己的 WebSocket 訂閱推送判斷，腳本不另外讀寫伺服器。
 */
import { appendFileSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { expect, test, type Browser, type Page } from '@playwright/test'
import { getCardById as getBaseCardById } from '@/data/cards/base-cards'
import { CHOICE_ACTIVE_CARD_IDS, CHOICE_INSTANT_CARD_IDS, instantChoiceAvailable, type ChoiceCardLookup } from '@/lib/choice-effects'
import { freeSummonEffect, freeSummonOptions, type InstantCheck, type SummonZones } from '@/lib/free-summon'
import { artifactTurn, closeScoreModal, discardUntilWithinLimit, resolveChoice, turnKey, type LiveRoom } from '../../tests/server/ui-helpers'

const LOBBY = 'https://game.yanchen.app'
const GAME = 'https://vale.yanchen.app/the-vale-of-eternity'
const VIEWPORT = { width: 1280, height: 720 }
const BEAT = Number(process.env.VDD_BEAT ?? 700)
const LABELS = { a: '玩家甲', b: '玩家乙' } as const

interface Account {
  name: string
  email: string
  password: string
}

function required(name: string): string {
  const value = process.env[name]
  if (!value) throw new Error(`缺少環境變數 ${name}`)
  return value
}

const OUT = required('VDD_OUT')
const accounts = JSON.parse(readFileSync(required('VDD_ACCOUNTS'), 'utf8')) as Record<'a' | 'b', Account>

interface Feed {
  room?: LiveRoom
}

interface Player {
  key: 'a' | 'b'
  label: string
  page: Page
  startedAt: number
}

const chapters: { t: number; label: string }[] = []
let filmStart = 0

/** 在不錄影的瀏覽器登入大廳，回傳登入後的 cookie；只留在記憶體。 */
async function lobbyState(browser: Browser, account: Account) {
  const context = await browser.newContext()
  const page = await context.newPage()
  await page.goto(`${LOBBY}/login.html?return=%2F`)
  const form = page.locator('form').filter({ has: page.locator('input[autocomplete="username"]') })
  await form.locator('input[type="email"]').fill(account.email)
  await form.locator('input[type="password"]').fill(account.password)
  await form.getByRole('button', { name: '登入' }).click()
  await page.waitForURL(url => !url.pathname.includes('login'), { timeout: 30_000 })
  const state = await context.storageState()
  await context.close()
  return state
}

/** 把頁面上所有文字節點裡的暱稱換成代稱，含之後新出現的節點。 */
function maskNames(pairs: [string, string][]): void {
  const fix = (node: Node) => {
    if (node.nodeType === Node.TEXT_NODE) {
      let text = node.nodeValue ?? ''
      for (const [from, to] of pairs) if (text.includes(from)) text = text.split(from).join(to)
      if (text !== node.nodeValue) node.nodeValue = text
      return
    }
    if (node instanceof HTMLInputElement) {
      for (const [from, to] of pairs) if (node.value.includes(from)) node.value = node.value.split(from).join(to)
    }
    node.childNodes.forEach(fix)
  }
  const replaceAll = (text: string) => pairs.reduce((acc, [from, to]) => acc.split(from).join(to), text)
  const valueProp = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!
  Object.defineProperty(HTMLInputElement.prototype, 'value', {
    ...valueProp,
    set(this: HTMLInputElement, v: string) { valueProp.set!.call(this, replaceAll(String(v))) },
  })
  const start = () => {
    fix(document.body)
    new MutationObserver(records => {
      for (const r of records) {
        if (r.type === 'characterData') fix(r.target)
        r.addedNodes.forEach(fix)
        if (r.type === 'attributes' && r.target instanceof HTMLInputElement) fix(r.target)
      }
    }).observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['value'] })
    document.addEventListener('input', e => e.target instanceof Node && fix(e.target), true)
  }
  if (document.body) start()
  else document.addEventListener('DOMContentLoaded', start)
}

function watchRoom(page: Page, feed: Feed): void {
  page.on('websocket', ws => {
    const subs = new Set<string>()
    ws.on('framesent', ({ payload }) => {
      try {
        const m = JSON.parse(String(payload))
        if (m.type === 'sub' && /^games\/[^/]+$/.test(m.path)) subs.add(m.id)
      } catch { /* 非 JSON 訊框不是訂閱 */ }
    })
    ws.on('framereceived', ({ payload }) => {
      try {
        const m = JSON.parse(String(payload))
        if (m.type === 'value' && subs.has(m.id) && m.value) feed.room = m.value as LiveRoom
      } catch { /* 非 JSON 訊框不是房間推送 */ }
    })
  })
}

async function openPlayer(browser: Browser, key: 'a' | 'b', feed: Feed): Promise<Player> {
  const storageState = await lobbyState(browser, accounts[key])
  const context = await browser.newContext({
    storageState,
    viewport: VIEWPORT,
    reducedMotion: 'reduce',
    recordVideo: { dir: `${OUT}/raw-${key}`, size: VIEWPORT },
  })
  await context.addInitScript(maskNames, [
    [accounts.a.name, LABELS.a],
    [accounts.b.name, LABELS.b],
  ] as [string, string][])
  const page = await context.newPage()
  page.on('dialog', dialog => dialog.dismiss())
  const mask = (text: string) => [[accounts.a.name, LABELS.a], [accounts.b.name, LABELS.b], [accounts.a.email, 'a@'], [accounts.b.email, 'b@']]
    .reduce((acc, [from, to]) => acc.split(from).join(to), text)
  page.on('console', msg => {
    if (msg.type() === 'error' || msg.type() === 'warning') appendFileSync(`${OUT}/console-${key}.log`, `${Date.now() - filmStart} ${msg.type()} ${mask(msg.text())}
`)
  })
  page.on('pageerror', err => appendFileSync(`${OUT}/console-${key}.log`, `${Date.now() - filmStart} pageerror ${mask(err.message)}
`))
  page.on('response', res => {
    if (res.status() >= 400) appendFileSync(`${OUT}/console-${key}.log`, `${Date.now() - filmStart} http ${res.status()} ${mask(res.url())}
`)
  })
  watchRoom(page, feed)
  return { key, label: LABELS[key], page, startedAt: Date.now() }
}

/** 兩個畫面同時疊上同一句步驟字幕，並記下章節時間。 */
async function caption(players: Player[], text: string): Promise<void> {
  chapters.push({ t: Date.now() - filmStart, label: text })
  await Promise.all(players.map(({ page }) => page.evaluate(value => {
    let el = document.getElementById('vdd-caption')
    if (!el) {
      el = document.createElement('div')
      el.id = 'vdd-caption'
      el.setAttribute('style', 'position:fixed;left:50%;bottom:28px;transform:translateX(-50%);z-index:2147483647;pointer-events:none;background:rgba(15,23,42,.88);color:#fff;font:600 22px/1.4 "Microsoft JhengHei","Noto Sans TC",sans-serif;padding:10px 22px;border-radius:12px;border:1px solid rgba(251,191,36,.6);max-width:90vw;text-align:center')
      document.body.appendChild(el)
    }
    el.textContent = value
  }, text).catch(() => undefined)))
}

const beat = (page: Page, factor = 1) => page.waitForTimeout(BEAT * factor)

async function turnChanged(feed: Feed, before: string, timeout = 6000): Promise<boolean> {
  const deadline = Date.now() + timeout
  while (Date.now() < deadline) {
    if (feed.room && turnKey(feed.room) !== before) return true
    await new Promise(resolve => setTimeout(resolve, 200))
  }
  return false
}

async function huntTurn(page: Page, feed: Feed, before: string): Promise<void> {
  const free = page.locator('[data-testid^="hunting-card-"]:not(:has([data-testid^="card-marker-"]))')
  const confirm = page.getByRole('button', { name: /確認選擇/ })
  await free.first().click()
  await beat(page)
  await confirm.click()
  if (await turnChanged(feed, before)) return
  await free.first().click()
  await beat(page, 0.5)
  await confirm.click()
}

const templateOf = (room: LiveRoom) => (instanceId: string) => {
  const card = room.cards[instanceId]
  return card ? getBaseCardById(card.cardId) : undefined
}

const choiceLookupOf = (room: LiveRoom): ChoiceCardLookup => instanceId => {
  const card = room.cards[instanceId]
  const template = card && getBaseCardById(card.cardId)
  return template ? { cardId: card.cardId, element: template.element, cost: card.cost, instanceId, name: template.nameTw } : undefined
}

function everyFreeSummonPathCompletes(summonedId: string, zones: SummonZones, maxField: number, cardOf: ReturnType<typeof templateOf>, instantOk: InstantCheck): boolean {
  if (!freeSummonEffect(cardOf(summonedId))) return instantOk(summonedId, zones)
  const options = freeSummonOptions(summonedId, zones, maxField, cardOf, instantOk)
  if (!options) return false
  const discardIds = options.discard === 'HAND_CARD' ? options.discardCandidates : [undefined]
  return discardIds.every(discardId => {
    const targets = options.targets.filter(id => id !== discardId)
    return targets.length > 0 && targets.every(targetId => {
      const discarded = discardId ?? summonedId
      const next = { hand: zones.hand.filter(id => id !== targetId && id !== discarded), field: [...zones.field.filter(id => id !== discarded), targetId] }
      return everyFreeSummonPathCompletes(targetId, next, maxField, cardOf, instantOk)
    })
  })
}

/** 天狗 A003 召喚後回牌庫頂、波瑞阿斯 A004 回手牌，不能用「離開手牌」確認召喚成功 */
const CARDS_LEAVING_FIELD_ON_SUMMON = ['A003', 'A004']
const coinValue = (stones: Record<string, number> = {}) => (stones.ONE ?? 0) + 3 * (stones.THREE ?? 0) + 6 * (stones.SIX ?? 0)

async function resolveFreeSummon(page: Page): Promise<void> {
  const modal = page.getByTestId('free-summon-modal')
  for (let i = 0; i < 4 && (await modal.isVisible()); i++) {
    await beat(page, 0.5)
    await modal.locator('[data-testid^="free-summon-option-"]').first().click()
  }
}

async function actionTurn(page: Page, feed: Feed, playerId: string, before: string): Promise<number> {
  const area = page.getByTestId('players-field-area')
  const sell = area.getByTitle(/^賣掉換/)
  const toHand = area.getByTitle('加入手牌')
  if (await sell.count()) {
    const count = await sell.count()
    await beat(page)
    await sell.first().click()
    await expect(sell).toHaveCount(count - 1)
  }
  await discardUntilWithinLimit(page, async () => feed.room?.players[playerId].stones)
  while (await toHand.count()) {
    const count = await toHand.count()
    await beat(page, 0.6)
    await toHand.first().click()
    await expect(toHand).toHaveCount(count - 1)
  }
  await beat(page, 0.4)
  const room = feed.room!
  const me = room.players[playerId]
  const hand = me.hand ?? []
  const field = me.field ?? []
  const choiceOf = choiceLookupOf(room)
  const instantOk: InstantCheck = (id, zones) => instantChoiceAvailable(id, zones, choiceOf)
  const affordable = hand.find(id =>
    !CARDS_LEAVING_FIELD_ON_SUMMON.includes(room.cards[id].cardId) &&
    room.cards[id].cost <= coinValue(me.stones) &&
    everyFreeSummonPathCompletes(id, { hand: hand.filter(h => h !== id), field: [...field, id] }, room.currentRound, templateOf(room), instantOk))
  let summoned = 0
  if (affordable && field.length < room.currentRound) {
    await page.locator(`[data-testid="hand-card-${affordable}"]`).click()
    await beat(page)
    await page.getByRole('button', { name: /召喚/ }).click()
    await resolveFreeSummon(page)
    const mayChoose = CHOICE_INSTANT_CARD_IDS.includes(room.cards[affordable].cardId) || freeSummonEffect(templateOf(room)(affordable))
    if (mayChoose) await resolveChoice(page)
    await expect.poll(() => feed.room?.players[playerId].hand ?? [], { timeout: 15_000 }).not.toContain(affordable)
    summoned = 1
    await beat(page)
    await closeScoreModal(page)
  }
  await discardUntilWithinLimit(page, async () => feed.room?.players[playerId].stones)
  await beat(page, 0.6)
  await page.getByTitle('結束你的回合').click()
  if (!(await turnChanged(feed, before))) {
    await discardUntilWithinLimit(page, async () => feed.room?.players[playerId].stones)
    await page.getByTitle('結束你的回合').click()
  }
  return summoned
}

async function resolutionTurn(page: Page, feed: Feed, playerId: string, before: string): Promise<void> {
  for (let i = 0; i < 20; i++) {
    const room = feed.room!
    const processed = room.resolutionState?.processedCards?.[playerId] ?? []
    const id = (room.resolutionState?.pendingCards?.[playerId] ?? []).find(p => !processed.includes(p))
    if (!id) break
    await beat(page, 0.6)
    await page.getByTestId(`player-field-${playerId}`).getByTestId(`card-compact-${id}`).click()
    await beat(page, 0.6)
    await page.getByTestId('resolution-confirm-button').click()
    if (CHOICE_ACTIVE_CARD_IDS.includes(room.cards[id].cardId)) await resolveChoice(page)
    await expect.poll(() => feed.room?.resolutionState?.processedCards?.[playerId] ?? [], { timeout: 15_000 }).toContain(id)
    await beat(page, 0.6)
    await closeScoreModal(page)
  }
  await discardUntilWithinLimit(page, async () => feed.room?.players[playerId].stones)
  await page.getByTestId('finish-resolution-btn').click()
  if (!(await turnChanged(feed, before))) {
    await discardUntilWithinLimit(page, async () => feed.room?.players[playerId].stones)
    await page.getByTestId('finish-resolution-btn').click()
  }
}

const PHASE_CAPTION: Record<string, string> = {
  HUNTING: '狩獵階段：兩人輪流從場上選牌',
  ACTION: '行動階段：賣牌換石頭、收進手牌、付石頭召喚',
  RESOLUTION: '結算階段：發動場上卡牌效果並計分',
}

test('VDD 正式站兩位玩家打完一局', async ({ browser }) => {
  mkdirSync(OUT, { recursive: true })
  const feed: Feed = {}
  const host = await openPlayer(browser, 'a', feed)
  const guest = await openPlayer(browser, 'b', feed)
  const players = [host, guest]
  filmStart = host.startedAt

  await host.page.goto(`${LOBBY}/`)
  await guest.page.goto(`${GAME}/`)
  await caption(players, '玩家甲已登入遊戲王大廳，點永恆山谷「開始遊戲」')
  await beat(host.page, 2)
  const card = host.page.locator('a[href="https://vale.yanchen.app/"]').filter({ hasText: '開始遊戲' })
  await card.scrollIntoViewIfNeeded()
  await beat(host.page, 1.5)
  await card.evaluate(a => a.removeAttribute('target'))
  await card.click()
  await host.page.waitForURL(url => url.href.startsWith(GAME), { timeout: 45_000 })
  await expect(host.page.getByTestId('home-page')).toBeVisible()
  await caption(players, '進入永恆山谷首頁，選「多人線上」')
  await beat(host.page, 2)
  await host.page.getByTestId('multiplayer-online-btn').click()
  await guest.page.getByTestId('multiplayer-online-btn').click()

  await caption(players, '玩家甲建立 2 人房間（基礎版）')
  await host.page.getByRole('button', { name: '建立遊戲房間' }).click()
  await beat(host.page)
  await host.page.getByRole('button', { name: '2 人', exact: true }).click()
  await beat(host.page, 0.6)
  await host.page.getByRole('button', { name: '基礎版' }).click()
  await beat(host.page)
  await host.page.getByRole('button', { name: /^(建立|創建)/ }).last().click()
  await expect(host.page.getByTestId('waiting-room')).toBeVisible()
  const roomCode = (await host.page.getByTestId('waiting-room').innerText()).match(/\d{6}/)![0]
  await beat(host.page, 1.5)

  await caption(players, '玩家乙輸入 6 位數房號加入')
  await guest.page.getByRole('button', { name: '加入遊戲房間' }).click()
  await beat(guest.page)
  await guest.page.getByPlaceholder('請輸入 6 位數房間代碼').pressSequentially(roomCode, { delay: 120 })
  await beat(guest.page)
  await guest.page.getByRole('button', { name: /^加入/ }).last().click()
  await expect(host.page.getByTestId('waiting-player-1')).toContainText(LABELS.b)
  await beat(host.page, 2)

  await caption(players, '玩家甲按開始遊戲，雙方同時進入第 1 回合')
  await host.page.getByTestId('start-game-btn').click()
  for (const { page } of players) await expect(page.getByTestId('hunting-phase')).toBeVisible()
  await expect.poll(() => feed.room?.status, { timeout: 15_000 }).toBe('HUNTING')

  const room0 = feed.room!
  const byId: Record<string, Player> = { [room0.playerIds[0]]: host, [room0.playerIds[1]]: guest }

  const shownPhase = new Set<string>()
  let lastRound = 0
  for (let step = 0; step < 600; step++) {
    const room = feed.room!
    if (room.status === 'ENDED') break
    if (room.currentRound !== lastRound) {
      lastRound = room.currentRound
      if (lastRound > 1) await caption(players, `第 ${lastRound} 回合`)
    }
    const phaseKey = `${room.status}`
    if (lastRound === 1 && !shownPhase.has(phaseKey) && PHASE_CAPTION[phaseKey]) {
      shownPhase.add(phaseKey)
      await caption(players, PHASE_CAPTION[phaseKey])
    }
    const before = turnKey(room)
    const choosingArtifact = room.status === 'HUNTING' && room.artifactSelectionPhase && !room.artifactSelectionPhase.isComplete
    const index = room.status === 'HUNTING' && !choosingArtifact ? room.huntingPhase!.currentPlayerIndex : room.currentPlayerIndex
    const playerId = room.playerIds[index]
    const { page } = byId[playerId]
    await closeScoreModal(page)
    await beat(page, 0.5)
    if (choosingArtifact) await artifactTurn(page, room, playerId)
    else if (room.status === 'HUNTING') await huntTurn(page, feed, before)
    if (room.status === 'ACTION') await actionTurn(page, feed, playerId, before)
    if (room.status === 'RESOLUTION') await resolutionTurn(page, feed, playerId, before)
    if (!(await turnChanged(feed, before, 20_000))) {
      await page.screenshot({ path: `${OUT}/stuck-${room.status}-round${room.currentRound}.png` })
      throw new Error(`${room.status} 第 ${room.currentRound} 回合操作後輪次沒有改變`)
    }
  }

  const ended = feed.room!
  expect(ended.status).toBe('ENDED')
  await caption(players, '10 回合結束：兩邊看到同一份最終排名與分數')
  const ordered = [...ended.playerIds].sort((x, y) =>
    ended.players[y].score - ended.players[x].score || (ended.players[y].field?.length ?? 0) - (ended.players[x].field?.length ?? 0))
  const saveResult = (extra: Record<string, unknown>) => writeFileSync(`${OUT}/result.json`, JSON.stringify({
    rounds: ended.currentRound,
    scores: Object.fromEntries(ended.playerIds.map(id => [byId[id].label, ended.players[id].score])),
    winner: byId[ordered[0]].label,
    chapters,
    offsets: Object.fromEntries(players.map(p => [p.key, p.startedAt - filmStart])),
    ...extra,
  }, null, 2))
  const endedAt = Date.now()
  const endModalMs: Record<string, number | null> = {}
  await Promise.all(players.map(async ({ key, page }) => {
    const shown = await page.getByRole('heading', { name: '遊戲結束' }).waitFor({ timeout: 90_000 }).then(() => true, () => false)
    endModalMs[key] = shown ? Date.now() - endedAt : null
  }))
  saveResult({ endModalMs })
  for (const { page } of players) {
    await expect(page.getByRole('heading', { name: '遊戲結束' })).toBeVisible()
    for (const id of ended.playerIds) {
      const row = page.getByTestId(`final-standing-${id}`)
      await expect(row.getByTestId('final-score')).toHaveText(String(ended.players[id].score))
      await expect(row).toContainText(byId[id].label)
    }
    await expect(page.getByTestId(`final-standing-${ordered[0]}`).getByTestId('final-rank')).toHaveText('1')
  }
  await beat(host.page, 5)

  await caption(players, '按「返回大廳」回到多人大廳')
  await host.page.getByTestId('back-to-lobby-btn').click()
  await guest.page.getByTestId('back-to-lobby-btn').click()
  await expect(host.page).toHaveURL(/\/multiplayer$/)
  await beat(host.page, 3)

  saveResult({ endModalMs, backToLobby: true })
  const videos = await Promise.all(players.map(async p => {
    const video = p.page.video()!
    await p.page.context().close()
    return [p.key, await video.path()]
  }))
  writeFileSync(`${OUT}/videos.json`, JSON.stringify(Object.fromEntries(videos), null, 2))
})
