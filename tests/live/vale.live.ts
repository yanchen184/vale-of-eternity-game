/**
 * 正式站可玩性驗收：從遊戲王大廳卡片進永恆山谷，單人與兩帳號線上各打完 10 回合到結算。
 * 輪到誰由遊戲頁自己的 WebSocket 推送判斷，腳本不另外讀寫伺服器。
 * 畫面上的大廳暱稱換成「玩家甲／玩家乙」，紀錄裡的暱稱與信箱也一併替換。
 * 執行：LIVE_OUT=<輸出資料夾> LIVE_ACCOUNTS_FILE=<兩個大廳帳號的 JSON> npx playwright test -c tests/live/playwright.config.ts
 */
import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { expect, test, type Browser, type BrowserContext, type Page } from '@playwright/test'
import { CHOICE_ACTIVE_CARD_IDS, CHOICE_INSTANT_CARD_IDS, instantChoiceAvailable } from '@/lib/choice-effects'
import { freeSummonEffect, type InstantCheck } from '@/lib/free-summon'
import {
  artifactTurn,
  CARDS_LEAVING_FIELD_ON_SUMMON,
  choiceLookupOf,
  closeScoreModal,
  coinValue,
  discardUntilWithinLimit,
  everyFreeSummonPathCompletes,
  resolveChoice,
  resolveFreeSummon,
  templateOf,
  turnKey,
  type LiveRoom,
} from '../server/ui-helpers'

const LOBBY = 'https://game.yanchen.app'
const GAME = 'https://vale.yanchen.app/the-vale-of-eternity'
const DESKTOP = { width: 1440, height: 900 }
const MOBILE = { width: 390, height: 844 }
const LABELS = { a: '玩家甲', b: '玩家乙' } as const

type Key = 'a' | 'b'

interface Account {
  name: string
  email: string
  password: string
}

interface Feed {
  room?: LiveRoom
}

interface Player {
  key: Key
  page: Page
  context: BrowserContext
}

interface Issues {
  console: string[]
  http: string[]
}

function required(name: string): string {
  const value = process.env[name]
  if (!value) throw new Error(`缺少環境變數 ${name}`)
  return value
}

const OUT = required('LIVE_OUT')
const accounts = JSON.parse(readFileSync(required('LIVE_ACCOUNTS_FILE'), 'utf8')) as Record<Key, Account>
const MASKS: [string, string][] = [
  [accounts.a.name, LABELS.a],
  [accounts.b.name, LABELS.b],
  [accounts.a.email, 'a@'],
  [accounts.b.email, 'b@'],
]
const mask = (text: string): string => MASKS.reduce((acc, [from, to]) => acc.split(from).join(to), text)

/** 在另一個 context 登入大廳，回傳登入後的 cookie；只留在記憶體。 */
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

/** 把頁面上所有文字節點與輸入框裡的暱稱、信箱換成代稱，含之後新出現的節點。 */
function maskNames(pairs: [string, string][]): void {
  const replaceAll = (text: string) => pairs.reduce((acc, [from, to]) => acc.split(from).join(to), text)
  const fix = (node: Node) => {
    if (node.nodeType === Node.TEXT_NODE) {
      const text = replaceAll(node.nodeValue ?? '')
      if (text !== node.nodeValue) node.nodeValue = text
      return
    }
    if (node instanceof HTMLInputElement && replaceAll(node.value) !== node.value) node.value = replaceAll(node.value)
    node.childNodes.forEach(fix)
  }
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

async function openPlayer(browser: Browser, browserName: string, key: Key, viewport: typeof DESKTOP, feed: Feed, issues: Issues): Promise<Player> {
  const storageState = await lobbyState(browser, accounts[key])
  const mobile = viewport.width < 768
  const context = await browser.newContext({
    storageState,
    viewport,
    hasTouch: mobile,
    reducedMotion: 'reduce',
    // Firefox 不支援 isMobile
    ...(mobile && browserName !== 'firefox' ? { isMobile: true } : {}),
  })
  await context.addInitScript(maskNames, MASKS)
  const page = await context.newPage()
  page.on('dialog', dialog => dialog.dismiss())
  page.on('console', msg => {
    if (msg.type() === 'error') issues.console.push(`${key} ${mask(msg.text())}`)
  })
  page.on('pageerror', err => issues.console.push(`${key} pageerror ${mask(err.message)}`))
  page.on('response', res => {
    if (res.status() >= 400) issues.http.push(`${key} ${res.status()} ${mask(res.url())}`)
  })
  page.on('requestfailed', req => {
    const reason = req.failure()?.errorText ?? ''
    // 換頁時瀏覽器主動取消的請求不算失敗
    if (!/abort|cancel/i.test(reason)) issues.http.push(`${key} failed ${reason} ${mask(req.url())}`)
  })
  watchRoom(page, feed)
  return { key, page, context }
}

/** 畫面不是白屏：根節點有內容且看得到文字。 */
async function expectNotBlank(page: Page): Promise<void> {
  await expect.poll(() => page.evaluate(() => (document.getElementById('root')?.innerText ?? '').trim().length)).toBeGreaterThan(0)
}

async function shot(page: Page, name: string): Promise<void> {
  await page.screenshot({ path: `${OUT}/${name}.png` })
}

/** 從大廳點永恆山谷卡片的「開始遊戲」進遊戲首頁。 */
async function enterFromLobby(page: Page): Promise<void> {
  await page.goto(`${LOBBY}/`)
  const card = page.locator('a[href="https://vale.yanchen.app/"]').filter({ hasText: '開始遊戲' })
  await card.scrollIntoViewIfNeeded()
  await card.evaluate(a => a.removeAttribute('target'))
  await card.click()
  await page.waitForURL(url => url.href.startsWith(GAME), { timeout: 45_000 })
  await expect(page.getByTestId('home-page')).toBeVisible()
  await expectNotBlank(page)
}

async function turnChanged(feed: Feed, before: string, timeout = 8000): Promise<boolean> {
  const deadline = Date.now() + timeout
  while (Date.now() < deadline) {
    if (feed.room && turnKey(feed.room) !== before) return true
    await new Promise(resolve => setTimeout(resolve, 200))
  }
  return false
}

/** 獵人等被指定的玩家選牌時，在那位玩家的畫面選第一張並確認。 */
async function settleHunterDiscard(byId: Record<string, Player>, feed: Feed): Promise<void> {
  const wait = feed.room?.hunterDiscard
  if (!wait) return
  const modal = byId[wait.targetPlayerId].page.getByTestId('hunter-discard-modal')
  await modal.locator('[data-testid^="hunter-discard-option-"]').first().click()
  await modal.getByTestId('hunter-discard-confirm').click()
  await expect.poll(() => feed.room?.hunterDiscard ?? null, { timeout: 15_000 }).toBeNull()
}

async function huntTurn(page: Page, feed: Feed, before: string): Promise<void> {
  const free = page.locator('[data-testid^="hunting-card-"]:not(:has([data-testid^="card-marker-"]))')
  const confirm = page.getByRole('button', { name: /確認選擇/ })
  await free.first().click()
  await confirm.click()
  if (await turnChanged(feed, before)) return
  await free.first().click()
  await confirm.click()
}

const stonesOf = (feed: Feed, playerId: string) => async () => feed.room?.players[playerId].stones

async function processNextResolutionCard(page: Page, feed: Feed, playerId: string): Promise<boolean> {
  const room = feed.room!
  const processed = room.resolutionState?.processedCards?.[playerId] ?? []
  const id = (room.resolutionState?.pendingCards?.[playerId] ?? []).find(p => !processed.includes(p))
  if (!id) return false
  await page.getByTestId(`player-field-${playerId}`).getByTestId(`card-compact-${id}`).click()
  await page.getByTestId('resolution-confirm-button').click()
  if (CHOICE_ACTIVE_CARD_IDS.includes(room.cards[id].cardId)) await resolveChoice(page)
  // 精靈的待處理效果處理完時 resolutionState 會清掉
  await expect.poll(() => {
    const state = feed.room?.resolutionState
    return !state || (state.processedCards?.[playerId] ?? []).includes(id)
  }, { timeout: 15_000 }).toBe(true)
  await closeScoreModal(page)
  return true
}

async function actionTurn(byId: Record<string, Player>, feed: Feed, playerId: string, before: string): Promise<void> {
  const { page } = byId[playerId]
  const area = page.getByTestId('players-field-area')
  const sell = area.getByTitle(/^賣掉換/)
  const toHand = area.getByTitle('加入手牌')
  if (await sell.count()) {
    const count = await sell.count()
    await sell.first().click()
    await expect(sell).toHaveCount(count - 1)
  }
  await discardUntilWithinLimit(page, stonesOf(feed, playerId))
  while (await toHand.count()) {
    const count = await toHand.count()
    await toHand.first().click()
    await expect(toHand).toHaveCount(count - 1)
  }
  const room = feed.room!
  const me = room.players[playerId]
  const hand = me.hand ?? []
  const field = me.field ?? []
  const others = Object.entries(room.players)
    .filter(([pid]) => pid !== playerId)
    .map(([pid, p]) => ({ playerId: pid, field: p.field ?? [] }))
  const choiceOf = choiceLookupOf(room)
  const instantOk: InstantCheck = (id, zones) => instantChoiceAvailable(id, { ...zones, others }, choiceOf)
  const affordable = hand.find(id =>
    !CARDS_LEAVING_FIELD_ON_SUMMON.includes(room.cards[id].cardId) &&
    room.cards[id].cost <= coinValue(me.stones) &&
    everyFreeSummonPathCompletes(id, { hand: hand.filter(h => h !== id), field: [...field, id] }, room.currentRound, templateOf(room), instantOk))
  if (affordable && field.length < room.currentRound) {
    await page.locator(`[data-testid="hand-card-${affordable}"]`).click()
    await page.getByRole('button', { name: /召喚/ }).click()
    await resolveFreeSummon(page)
    const mayChoose = CHOICE_INSTANT_CARD_IDS.includes(room.cards[affordable].cardId) || freeSummonEffect(templateOf(room)(affordable))
    if (mayChoose) await resolveChoice(page)
    await expect.poll(() => feed.room?.players[playerId].hand ?? [], { timeout: 15_000 }).not.toContain(affordable)
    await settleHunterDiscard(byId, feed)
    await closeScoreModal(page)
    if (feed.room?.resolutionState?.genie?.playerId === playerId) {
      for (let i = 0; i < 20 && (await processNextResolutionCard(page, feed, playerId)); i++);
    }
  }
  await discardUntilWithinLimit(page, stonesOf(feed, playerId))
  await page.getByTitle('結束你的回合').click()
  if (!(await turnChanged(feed, before))) {
    await discardUntilWithinLimit(page, stonesOf(feed, playerId))
    await page.getByTitle('結束你的回合').click()
  }
}

async function resolutionTurn(page: Page, feed: Feed, playerId: string, before: string): Promise<void> {
  for (let i = 0; i < 20 && (await processNextResolutionCard(page, feed, playerId)); i++);
  await discardUntilWithinLimit(page, stonesOf(feed, playerId))
  await page.getByTestId('finish-resolution-btn').click()
  if (!(await turnChanged(feed, before))) {
    await discardUntilWithinLimit(page, stonesOf(feed, playerId))
    await page.getByTestId('finish-resolution-btn').click()
  }
}

/** 依推送的房間狀態，只透過輪到的那位玩家畫面操作，打到 ENDED；中途在第 3 回合行動階段截圖。 */
async function playToEnd(byId: Record<string, Player>, feed: Feed, tag: string): Promise<LiveRoom> {
  let midShot = false
  for (let step = 0; step < 800; step++) {
    const room = feed.room!
    if (room.status === 'ENDED') return room
    await settleHunterDiscard(byId, feed)
    const before = turnKey(room)
    const choosingArtifact = room.status === 'HUNTING' && room.artifactSelectionPhase && !room.artifactSelectionPhase.isComplete
    const index = room.status === 'HUNTING' && !choosingArtifact ? room.huntingPhase!.currentPlayerIndex : room.currentPlayerIndex
    const playerId = room.playerIds[index]
    const { page } = byId[playerId]
    await closeScoreModal(page)
    if (!midShot && room.status === 'ACTION' && room.currentRound >= 3) {
      midShot = true
      for (const p of Object.values(byId)) await shot(p.page, `${tag}-ingame-${p.key}`)
    }
    if (choosingArtifact) await artifactTurn(page, room, playerId)
    else if (room.status === 'HUNTING') await huntTurn(page, feed, before)
    if (room.status === 'ACTION') await actionTurn(byId, feed, playerId, before)
    if (room.status === 'RESOLUTION') await resolutionTurn(page, feed, playerId, before)
    if (!(await turnChanged(feed, before, 25_000))) {
      await shot(page, `${tag}-stuck-${room.status}-round${room.currentRound}`)
      throw new Error(`${room.status} 第 ${room.currentRound} 回合操作後輪次沒有改變`)
    }
  }
  throw new Error('超過 800 步仍未結束')
}

/** 結算畫面：每位玩家的分數與資料一致，第 1 名正確。 */
async function expectEndScreen(byId: Record<string, Player>, room: LiveRoom, tag: string): Promise<void> {
  const ordered = [...room.playerIds].sort((x, y) =>
    room.players[y].score - room.players[x].score ||
    (room.players[y].field?.length ?? 0) - (room.players[x].field?.length ?? 0))
  const keyOf = (id: string) => [room.players[id].score, room.players[id].field?.length ?? 0]
  const leaders = room.playerIds.filter(id => keyOf(id)[0] === keyOf(ordered[0])[0] && keyOf(id)[1] === keyOf(ordered[0])[1])
  for (const [viewerId, p] of Object.entries(byId)) {
    await expect(p.page.getByRole('heading', { name: '遊戲結束' })).toBeVisible({ timeout: 30_000 })
    const outcome = room.playerIds.length === 1 ? 'solo' : !leaders.includes(viewerId) ? 'defeat' : leaders.length > 1 ? 'tie' : 'victory'
    await expect(p.page.getByTestId('game-outcome'), `${p.key} 的勝負標題`).toHaveAttribute('data-outcome', outcome)
    await expect(p.page.getByTestId('game-outcome-title')).toHaveText({ solo: '本局完成', victory: '勝利', tie: '平手', defeat: '落敗' }[outcome])
    appendFileSync(`${OUT}/summary.log`, `${tag} ${p.key} outcome=${outcome}\n`)
    for (const id of room.playerIds) {
      await expect(p.page.getByTestId(`final-standing-${id}`).getByTestId('final-score')).toHaveText(String(room.players[id].score))
    }
    await expect(p.page.getByTestId(`final-standing-${ordered[0]}`).getByTestId('final-rank')).toHaveText('1')
    await expectNotBlank(p.page)
    await shot(p.page, `${tag}-end-${p.key}`)
  }
}

function writeSummary(tag: string, issues: Issues, room: LiveRoom, extra: Record<string, unknown>): void {
  writeFileSync(`${OUT}/${tag}.json`, JSON.stringify({
    tag,
    ...extra,
    rounds: room.currentRound,
    status: room.status,
    scores: room.playerIds.map(id => room.players[id].score),
    consoleErrors: issues.console,
    httpErrors: issues.http,
  }, null, 2))
  appendFileSync(`${OUT}/summary.log`, `${tag} rounds=${room.currentRound} status=${room.status} console=${issues.console.length} http=${issues.http.length}\n`)
}

test.beforeAll(() => mkdirSync(OUT, { recursive: true }))

for (const [label, viewport, expansion] of [['1440', DESKTOP, true], ['390', MOBILE, false]] as const) {
  test(`單人模式 ${label} 打到結算`, async ({ browser, browserName }) => {
    const tag = `${browserName}-solo-${label}`
    const feed: Feed = {}
    const issues: Issues = { console: [], http: [] }
    const player = await openPlayer(browser, browserName, 'a', viewport, feed, issues)
    try {
      const { page } = player
      await enterFromLobby(page)
      await shot(page, `${tag}-home`)
      await page.getByTestId('single-player-btn').click()
      await expect(page.getByTestId('lobby-page')).toBeVisible()
      const toggle = page.getByTestId('expansion-mode-toggle')
      if ((await toggle.isChecked()) !== expansion) await toggle.click()
      await page.getByTestId('start-game-btn').click()
      await page.waitForURL(/\/multiplayer\/[^/]+$/, { timeout: 45_000 })
      await expect.poll(() => feed.room?.status, { timeout: 30_000 }).toBe('HUNTING')
      const byId = { [feed.room!.playerIds[0]]: player }
      const ended = await playToEnd(byId, feed, tag)
      await expectEndScreen(byId, ended, tag)
      writeSummary(tag, issues, ended, { browserName, viewport, mode: 'solo', expansion })
    } finally {
      await player.context.close()
    }
  })
}

test('兩帳號線上 1440＋390 打到結算', async ({ browser, browserName }) => {
  const tag = `${browserName}-online`
  const feed: Feed = {}
  const issues: Issues = { console: [], http: [] }
  const host = await openPlayer(browser, browserName, 'a', DESKTOP, feed, issues)
  const guest = await openPlayer(browser, browserName, 'b', MOBILE, feed, issues)
  try {
    await enterFromLobby(host.page)
    await enterFromLobby(guest.page)
    await host.page.getByTestId('multiplayer-online-btn').click()
    await guest.page.getByTestId('multiplayer-online-btn').click()

    await host.page.getByRole('button', { name: '建立遊戲房間' }).click()
    await host.page.getByRole('button', { name: '2 人', exact: true }).click()
    await host.page.getByRole('button', { name: '基礎版' }).click()
    await host.page.getByRole('button', { name: /^(建立|創建)/ }).last().click()
    await expect(host.page.getByTestId('waiting-room')).toBeVisible()
    const roomCode = (await host.page.getByTestId('waiting-room').innerText()).match(/\d{6}/)![0]

    await guest.page.getByRole('button', { name: '加入遊戲房間' }).click()
    await guest.page.getByPlaceholder('請輸入 6 位數房間代碼').fill(roomCode)
    await guest.page.getByRole('button', { name: /^加入/ }).last().click()
    await expect(host.page.getByTestId('waiting-player-1')).toContainText(LABELS.b)

    await host.page.getByTestId('start-game-btn').click()
    for (const { page } of [host, guest]) await expect(page.getByTestId('hunting-phase')).toBeVisible()
    await expect.poll(() => feed.room?.status, { timeout: 15_000 }).toBe('HUNTING')
    const room0 = feed.room!
    const byId = { [room0.playerIds[0]]: host, [room0.playerIds[1]]: guest }
    const ended = await playToEnd(byId, feed, tag)
    await expectEndScreen(byId, ended, tag)
    await host.page.getByTestId('back-to-lobby-btn').click()
    await expect(host.page).toHaveURL(/\/multiplayer$/)
    writeSummary(tag, issues, ended, { browserName, viewports: [DESKTOP, MOBILE], mode: 'online' })
  } finally {
    await host.context.close()
    await guest.context.close()
  }
})
