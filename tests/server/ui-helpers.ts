/** 真實畫面測試共用的操作：對局伺服器是本機 wrangler dev（tests/server/wrangler.ui.toml），非本機的連線一律擋下。 */
import { randomUUID } from 'node:crypto'
import { writeFileSync } from 'node:fs'
import { expect, test, type APIRequestContext, type Browser, type Page } from '@playwright/test'
import { getCardById as getBaseCardById } from '@/data/cards/base-cards'
import { CHOICE_ACTIVE_CARD_IDS, CHOICE_INSTANT_CARD_IDS, instantChoiceAvailable, type ChoiceCardLookup } from '@/lib/choice-effects'
import { freeSummonEffect, freeSummonOptions, type InstantCheck, type SummonZones } from '@/lib/free-summon'
import { UI_GAME_ORIGIN, UI_LOBBY_ORIGIN } from './ui-origins'

export interface Viewport {
  width: number
  height: number
}

export interface LiveRoom {
  status: 'WAITING' | 'HUNTING' | 'ACTION' | 'RESOLUTION' | 'ENDED'
  currentRound: number
  playerIds: string[]
  currentPlayerIndex: number
  isExpansionMode?: boolean
  huntingPhase?: { currentPlayerIndex: number }
  artifactSelectionPhase?: { isComplete?: boolean; selections?: Record<string, string>; confirmations?: Record<string, boolean> } | null
  artifactSelections?: Record<string, Record<string, string>>
  passedPlayerIds?: string[]
  players: Record<string, { name: string; score: number; field?: string[]; hand?: string[]; currentDrawnCards?: string[]; stones?: Record<string, number> }>
  cards: Record<string, { cost: number; cardId: string }>
  resolutionState?: { pendingCards?: Record<string, string[]>; processedCards?: Record<string, string[]>; genie?: { playerId: string } }
  hunterDiscard?: { playerId: string; targetPlayerId: string; sourceId: string; candidateIds: string[]; deadline: number } | null
}

export const PLAYER_NAMES = ['甲', '乙', '丙', '丁']

const isLocal = (url: string | URL): boolean => ['127.0.0.1', 'localhost'].includes(new URL(url).hostname)

interface PlayerOptions {
  viewport?: Viewport
  /** 給定時先在測試大廳註冊這個暱稱並登入；遊戲頁只有大廳登入後才能進入。 */
  lobbyName?: string
}

export async function openPlayer(browser: Browser, { viewport, lobbyName }: PlayerOptions = {}): Promise<Page> {
  // 結算待處理牌的呼吸動畫無限縮放，Playwright 會一直判定元素不穩定而點不下去；減少動態時動畫只跑一次。
  const context = await browser.newContext({
    reducedMotion: 'reduce',
    ...(viewport ? { viewport, hasTouch: viewport.width < 768, isMobile: viewport.width < 768 } : {}),
  })
  await context.route(url => /^https?:$/.test(url.protocol) && !isLocal(url), route => route.abort())
  await context.routeWebSocket(url => !isLocal(url), socket => socket.close())
  const page = await context.newPage()
  if (lobbyName) lobbyEmails.set(page, await registerOnTestLobby(context.request, lobbyName))
  return page
}

const TEST_LOBBY_PASSWORD = process.env.LOBBY_TEST_PASSWORD ?? `Test-${randomUUID()}`
const lobbyEmails = new WeakMap<Page, string>()

/** openPlayer 註冊的測試大廳帳號電子郵件；換一個瀏覽器登入同一帳號時用。 */
export function lobbyEmailOf(page: Page): string {
  const email = lobbyEmails.get(page)
  if (!email) throw new Error('這個頁面沒有註冊測試大廳帳號')
  return email
}

/** 在另一個瀏覽器 context 以既有測試大廳帳號登入。 */
export async function loginOnTestLobby(request: APIRequestContext, email: string): Promise<void> {
  const response = await request.post(`${TEST_LOBBY_ORIGIN}/api/auth/login`, { data: { email, password: TEST_LOBBY_PASSWORD } })
  expect(response.ok(), await response.text()).toBe(true)
}

/** 測試大廳（tests/lobby/fakeLobby.mjs）的位置，與 tests/server/playwright.config.ts 的 webServer 一致。 */
export const TEST_LOBBY_ORIGIN = UI_LOBBY_ORIGIN

/** 以 API 註冊測試大廳帳號；回應的 session cookie 存進這個瀏覽器 context。回傳電子郵件。 */
async function registerOnTestLobby(request: APIRequestContext, name: string): Promise<string> {
  const email = `${randomUUID()}@example.test`
  const response = await request.post(`${TEST_LOBBY_ORIGIN}/api/auth/register`, {
    data: { name, email, password: TEST_LOBBY_PASSWORD },
  })
  expect(response.ok(), await response.text()).toBe(true)
  return email
}

export const shot = (page: Page, name: string): Promise<Buffer> =>
  page.screenshot({ path: test.info().outputPath(`${name}.png`) })

/** 測試讀取與佈置用；GET 讀取、PATCH 合併寫入，只有測試 Worker 入口（tests/server/ui-worker.ts）有這個路徑。 */
export const roomUrl = (gameId: string): string => `${UI_GAME_ORIGIN}/__test/db/games/${gameId}`

export const fetchRoom = async (request: APIRequestContext, gameId: string): Promise<LiveRoom> =>
  (await (await request.get(roomUrl(gameId))).json()) as LiveRoom

export const gameIdOf = (page: Page): string => page.url().split('/').pop()!

interface StartOptions {
  players?: number
  expansion?: boolean
  viewport?: Viewport
}

/** 甲建房，其他人依序加入，甲開始遊戲；回傳順序同加入順序。 */
export async function startGame(browser: Browser, { players = 2, expansion = false, viewport }: StartOptions = {}): Promise<Page[]> {
  const pages = await Promise.all(PLAYER_NAMES.slice(0, players).map(lobbyName => openPlayer(browser, { viewport, lobbyName })))
  const [host, ...guests] = pages
  await host.goto('multiplayer')
  await host.getByRole('button', { name: '建立遊戲房間' }).click()
  await expect(host.getByPlaceholder('請輸入您的名字')).toHaveValue(PLAYER_NAMES[0])
  await host.getByRole('button', { name: `${players} 人`, exact: true }).click()
  await host.getByRole('button', { name: expansion ? /^擴充版/ : '基礎版' }).click()
  await shot(host, '1-create')
  await host.getByRole('button', { name: /^(建立|創建)/ }).last().click()
  await expect(host.getByTestId('waiting-room')).toBeVisible()
  const roomCode = (await host.getByTestId('waiting-room').innerText()).match(/\d{6}/)![0]

  for (const [i, guest] of guests.entries()) {
    await guest.goto('multiplayer')
    await guest.getByRole('button', { name: '加入遊戲房間' }).click()
    await expect(guest.getByPlaceholder('請輸入您的名字')).toHaveValue(PLAYER_NAMES[i + 1])
    await guest.getByPlaceholder('請輸入 6 位數房間代碼').fill(roomCode)
    await guest.getByRole('button', { name: /^加入/ }).last().click()
    await expect(host.getByTestId(`waiting-player-${i + 1}`)).toContainText(PLAYER_NAMES[i + 1])
  }
  await shot(host, '2-waiting')
  await host.getByTestId('start-game-btn').click()
  for (const page of pages) await expect(page.getByTestId('hunting-phase')).toBeVisible()
  return pages
}

/** 輪次狀態；變了代表剛才的確認、結束回合或完成結算生效。 */
export const turnKey = (room: LiveRoom): string =>
  JSON.stringify([
    room.status,
    room.currentRound,
    room.currentPlayerIndex,
    room.huntingPhase?.currentPlayerIndex,
    room.passedPlayerIds,
    room.artifactSelectionPhase?.isComplete,
    Object.keys(room.artifactSelectionPhase?.confirmations ?? {}).length,
  ])

export async function turnChanged(request: APIRequestContext, gameId: string, before: string, timeout = 4000): Promise<boolean> {
  const deadline = Date.now() + timeout
  while (Date.now() < deadline) {
    if (turnKey(await fetchRoom(request, gameId)) !== before) return true
    await new Promise(resolve => setTimeout(resolve, 250))
  }
  return false
}

export async function closeScoreModal(page: Page): Promise<void> {
  const close = page.getByTestId('modal-close-button')
  if (await close.first().isVisible()) await close.first().click()
}

export async function huntTurn(page: Page, request: APIRequestContext, gameId: string, before: string): Promise<void> {
  const free = page.locator('[data-testid^="hunting-card-"]:not(:has([data-testid^="card-marker-"]))')
  const confirm = page.getByRole('button', { name: /確認選擇/ })
  await free.first().click()
  await confirm.click()
  if (await turnChanged(request, gameId, before)) return
  await free.first().click()
  await confirm.click()
}

/** 只選確認後不必再做選擇的行動型神器，避免測試卡在神器的額外選擇畫面。 */
const PLAIN_ARTIFACTS: Record<string, string> = { incense_burner: '香爐', monkey_king_staff: '齊天大聖金箍棒' }

export async function artifactTurn(page: Page, room: LiveRoom, playerId: string): Promise<string> {
  const previous = room.artifactSelections?.[playerId]?.[room.currentRound - 1]
  const [artifactId, name] = Object.entries(PLAIN_ARTIFACTS).find(([id]) => id !== previous)!
  await page.locator('button:not([disabled])', { has: page.locator(`img[alt="${name}"]`) }).click()
  await expect(page.getByTestId(`artifact-marker-${artifactId}`)).toBeVisible()
  await page.getByRole('button', { name: /確認選擇/ }).click()
  return artifactId
}

export const templateOf = (room: LiveRoom) => (instanceId: string) => {
  const card = room.cards[instanceId]
  return card ? getBaseCardById(card.cardId) : undefined
}

export const choiceLookupOf = (room: LiveRoom): ChoiceCardLookup => instanceId => {
  const card = room.cards[instanceId]
  const template = card && getBaseCardById(card.cardId)
  return template ? { cardId: card.cardId, element: template.element, cost: card.cost, instanceId, name: template.nameTw } : undefined
}

/** 免費召喚視窗不管選哪個選項，整條連鎖都能完成；連鎖最後一張的選擇型即時效果也要能完成。 */
export function everyFreeSummonPathCompletes(
  summonedId: string,
  zones: SummonZones,
  maxField: number,
  cardOf: ReturnType<typeof templateOf>,
  instantOk: InstantCheck
): boolean {
  if (!freeSummonEffect(cardOf(summonedId))) return instantOk(summonedId, zones)
  const options = freeSummonOptions(summonedId, zones, maxField, cardOf, instantOk)
  if (!options) return false
  const discardIds = options.discard === 'HAND_CARD' ? options.discardCandidates : [undefined]
  return discardIds.every(discardId => {
    const targets = options.targets.filter(id => id !== discardId)
    return targets.length > 0 && targets.every(targetId => {
      const discarded = discardId ?? summonedId
      const next = {
        hand: zones.hand.filter(id => id !== targetId && id !== discarded),
        field: [...zones.field.filter(id => id !== discarded), targetId],
      }
      return everyFreeSummonPathCompletes(targetId, next, maxField, cardOf, instantOk)
    })
  })
}

/** 天狗 A003 召喚後回牌庫頂、波瑞阿斯 A004 回手牌，不能用「離開手牌」確認召喚成功 */
export const CARDS_LEAVING_FIELD_ON_SUMMON = ['A003', 'A004']

export const coinValue = (stones: Record<string, number> = {}): number =>
  (stones.ONE ?? 0) + 3 * (stones.THREE ?? 0) + 6 * (stones.SIX ?? 0)

/** 畫面右側「石頭 N / 上限 顆」的 N。 */
async function shownStoneCount(page: Page): Promise<number | undefined> {
  const text = await page.getByTestId('stone-limit-status').textContent()
  const match = text?.match(/石頭 (\d+) \//)
  return match ? Number(match[1]) : undefined
}

const stoneCount = (stones: Record<string, number> = {}): number =>
  Object.values(stones).reduce((sum, n) => sum + Math.max(0, n), 0)

/**
 * 一顆一顆丟到不超量。storedStones 讀資料庫的石頭表；畫面經 WebSocket 收新值，兩者到達時間不同，
 * 所以先等丟石請求結束（aria-busy 解除）、再等畫面石頭數等於資料庫，此時還有按鈕才代表仍超量。
 */
export async function discardUntilWithinLimit(page: Page, storedStones: () => Promise<Record<string, number> | undefined>): Promise<void> {
  const discard = page.locator('[data-testid^="discard-stone-"]')
  const busy = page.getByTestId('stone-limit-status').locator('[aria-busy="true"]')
  for (;;) {
    await expect(busy).toHaveCount(0)
    await expect.poll(async () => (await shownStoneCount(page)) === stoneCount(await storedStones())).toBe(true)
    if (!(await discard.count())) return
    await discard.first().click()
  }
}

export const discardExcess = (page: Page, request: APIRequestContext, gameId: string, playerId: string): Promise<void> =>
  discardUntilWithinLimit(page, async () => (await fetchRoom(request, gameId)).players[playerId].stones)

/** 免費召喚視窗出現時，一路選第一個選項到視窗關閉。 */
export async function resolveFreeSummon(page: Page): Promise<void> {
  const modal = page.getByTestId('free-summon-modal')
  for (let i = 0; i < 4 && (await modal.isVisible()); i++) {
    await modal.locator('[data-testid^="free-summon-option-"]').first().click()
  }
}

/** 選擇型效果視窗出現時（等最多 timeout），依序點選項直到能確認，然後確認。 */
export async function resolveChoice(page: Page, timeout = 1500): Promise<boolean> {
  const modal = page.getByTestId('choice-effect-modal')
  const shown = await modal.waitFor({ state: 'visible', timeout }).then(() => true, () => false)
  if (!shown) return false
  const confirm = modal.getByTestId('choice-confirm')
  const options = modal.locator('[data-testid^="choice-option-"]')
  const copyStep = page.locator('[data-testid="choice-effect-modal"][data-step="copy"]')
  for (let step = 0; step < 2; step++) {
    for (let i = 0; i < (await options.count()) && !(await confirm.isEnabled()); i++) await options.nth(i).click()
    await confirm.click()
    if (step > 0 || !(await copyStep.waitFor({ state: 'visible', timeout: 1000 }).then(() => true, () => false))) break
  }
  await expect(modal).toBeHidden()
  return true
}

/**
 * 賣第一張剛拿的牌，超過石頭上限先丟石頭，其餘加入手牌；付得起就召喚一張；最後結束回合。
 * 召喚先寫入上場、再寫入即時效果，效果加的石頭可能在按結束時才超量，此時丟掉超量再按一次。
 */
export async function actionTurn(pages: Record<string, Page>, request: APIRequestContext, gameId: string, playerId: string, before: string): Promise<number> {
  const page = pages[playerId]
  const area = page.getByTestId('players-field-area')
  const sell = area.getByTitle(/^賣掉換/)
  const toHand = area.getByTitle('加入手牌')
  if (await sell.count()) {
    const count = await sell.count()
    await sell.first().click()
    await expect(sell).toHaveCount(count - 1)
  }
  await discardExcess(page, request, gameId, playerId)
  while (await toHand.count()) {
    const count = await toHand.count()
    await toHand.first().click()
    await expect(toHand).toHaveCount(count - 1)
  }
  let summoned = 0
  const room = await fetchRoom(request, gameId)
  const me = room.players[playerId]
  const hand = me.hand ?? []
  const field = me.field ?? []
  const choiceOf = choiceLookupOf(room)
  const others = Object.entries(room.players)
    .filter(([pid]) => pid !== playerId)
    .map(([pid, p]) => ({ playerId: pid, field: p.field ?? [] }))
  const instantOk: InstantCheck = (id, zones) => instantChoiceAvailable(id, { ...zones, others }, choiceOf)
  const affordable = hand.find(id =>
    !CARDS_LEAVING_FIELD_ON_SUMMON.includes(room.cards[id].cardId) &&
    room.cards[id].cost <= coinValue(me.stones) &&
    everyFreeSummonPathCompletes(id, { hand: hand.filter(h => h !== id), field: [...field, id] }, room.currentRound, templateOf(room), instantOk)
  )
  if (affordable && (me.field?.length ?? 0) < room.currentRound) {
    await page.locator(`[data-testid="hand-card-${affordable}"]`).click()
    await page.getByRole('button', { name: /召喚/ }).click()
    await resolveFreeSummon(page)
    const mayChoose = CHOICE_INSTANT_CARD_IDS.includes(room.cards[affordable].cardId) || freeSummonEffect(templateOf(room)(affordable))
    if (mayChoose) await resolveChoice(page)
    await expect.poll(async () => (await fetchRoom(request, gameId)).players[playerId].hand ?? []).not.toContain(affordable)
    summoned = 1
    await settleHunterDiscard(pages, request, gameId)
    await closeScoreModal(page)
    if ((await fetchRoom(request, gameId)).resolutionState?.genie?.playerId === playerId) {
      for (let i = 0; i < 20 && (await processNextResolutionCard(page, request, gameId, playerId)); i++);
    }
  }
  await discardExcess(page, request, gameId, playerId)
  await page.getByTitle('結束你的回合').click()
  if (!(await turnChanged(request, gameId, before))) {
    await discardExcess(page, request, gameId, playerId)
    await page.getByTitle('結束你的回合').click()
  }
  return summoned
}

/** 獵人等待被指定的玩家選牌時，在被指定玩家的畫面選第一張並確認，等到等待解除。 */
export async function settleHunterDiscard(pages: Record<string, Page>, request: APIRequestContext, gameId: string): Promise<void> {
  const wait = (await fetchRoom(request, gameId)).hunterDiscard
  if (!wait) return
  const modal = pages[wait.targetPlayerId].getByTestId('hunter-discard-modal')
  await modal.locator('[data-testid^="hunter-discard-option-"]').first().click()
  await modal.getByTestId('hunter-discard-confirm').click()
  await expect.poll(async () => (await fetchRoom(request, gameId)).hunterDiscard ?? null).toBeNull()
}

/** 處理一張未處理的結算牌，回傳是否還有；處理後可能有別張牌變得能發動，所以每張都重讀資料庫。 */
export async function processNextResolutionCard(page: Page, request: APIRequestContext, gameId: string, playerId: string): Promise<boolean> {
  const room = await fetchRoom(request, gameId)
  const processed = room.resolutionState?.processedCards?.[playerId] ?? []
  const id = (room.resolutionState?.pendingCards?.[playerId] ?? []).find(p => !processed.includes(p))
  if (!id) return false
  await page.getByTestId(`player-field-${playerId}`).getByTestId(`card-compact-${id}`).click()
  await page.getByTestId('resolution-confirm-button').click()
  if (CHOICE_ACTIVE_CARD_IDS.includes(room.cards[id].cardId)) await resolveChoice(page)
  // 精靈的待處理效果處理完時 resolutionState 會清掉
  await expect.poll(async () => {
    const state = (await fetchRoom(request, gameId)).resolutionState
    return !state || (state.processedCards?.[playerId] ?? []).includes(id)
  }).toBe(true)
  await closeScoreModal(page)
  return true
}

/** 結算效果加的石頭可能在按完成時才顯示超量，此時丟掉超量再按一次。 */
export async function resolutionTurn(page: Page, request: APIRequestContext, gameId: string, playerId: string, before: string): Promise<void> {
  for (let i = 0; i < 20 && (await processNextResolutionCard(page, request, gameId, playerId)); i++);
  await discardExcess(page, request, gameId, playerId)
  await page.getByTestId('finish-resolution-btn').click()
  if (!(await turnChanged(request, gameId, before))) {
    await discardExcess(page, request, gameId, playerId)
    await page.getByTestId('finish-resolution-btn').click()
  }
}

export interface StepResult {
  room: LiveRoom
  summoned: number
  artifactId?: string
}

/** 由資料庫判斷輪到誰、在哪個階段，只透過那位玩家的畫面操作一步，等到輪次狀態改變。 */
export async function playStep(pages: Record<string, Page>, request: APIRequestContext, gameId: string): Promise<StepResult> {
  const room = await fetchRoom(request, gameId)
  if (room.status === 'ENDED') return { room, summoned: 0 }
  const before = turnKey(room)
  const choosingArtifact = room.status === 'HUNTING' && room.artifactSelectionPhase && !room.artifactSelectionPhase.isComplete
  const index = room.status === 'HUNTING' && !choosingArtifact ? room.huntingPhase!.currentPlayerIndex : room.currentPlayerIndex
  const playerId = room.playerIds[index]
  const page = pages[playerId]
  await closeScoreModal(page)
  let summoned = 0
  let artifactId: string | undefined
  if (choosingArtifact) artifactId = await artifactTurn(page, room, playerId)
  else if (room.status === 'HUNTING') await huntTurn(page, request, gameId, before)
  if (room.status === 'ACTION') summoned = await actionTurn(pages, request, gameId, playerId, before)
  if (room.status === 'RESOLUTION') await resolutionTurn(page, request, gameId, playerId, before)
  if (!(await turnChanged(request, gameId, before, 15_000))) {
    await shot(page, `stuck-${room.status}-round${room.currentRound}`)
    const now = await fetchRoom(request, gameId)
    writeFileSync(test.info().outputPath('stuck-room.json'), JSON.stringify({ playerId, before: room, now }, null, 2))
    throw new Error(`${room.status} 第 ${room.currentRound} 回合，${playerId} 操作後輪次沒有改變`)
  }
  return { room, summoned, artifactId }
}

/** 對每一頁驗證最終名次與分數跟資料庫一致。 */
export async function expectFinalStandings(pages: Page[], room: LiveRoom): Promise<void> {
  const { playerIds } = room
  const ordered = [...playerIds].sort((a, b) =>
    room.players[b].score - room.players[a].score ||
    (room.players[b].field?.length ?? 0) - (room.players[a].field?.length ?? 0))
  const keyOf = (id: string) => [room.players[id].score, room.players[id].field?.length ?? 0]
  const [topScore, topField] = keyOf(ordered[0])
  const leaders = playerIds.filter(id => keyOf(id)[0] === topScore && keyOf(id)[1] === topField)
  for (const [index, page] of pages.entries()) {
    await expect(page.getByRole('heading', { name: '遊戲結束' })).toBeVisible()
    const viewerId = playerIds[index]
    const outcome = playerIds.length === 1 ? 'solo' : !leaders.includes(viewerId) ? 'defeat' : leaders.length > 1 ? 'tie' : 'victory'
    await expect(page.getByTestId('game-outcome'), `${room.players[viewerId].name} 的勝負標題`).toHaveAttribute('data-outcome', outcome)
    await expect(page.getByTestId('game-outcome-title')).toHaveText({ solo: '本局完成', victory: '勝利', tie: '平手', defeat: '落敗' }[outcome])
    for (const playerId of playerIds) {
      const row = page.getByTestId(`final-standing-${playerId}`)
      await expect(row.getByTestId('final-score')).toHaveText(String(room.players[playerId].score))
      await expect(row).toContainText(room.players[playerId].name)
    }
    await expect(page.getByTestId(`final-standing-${ordered[0]}`).getByTestId('final-rank')).toHaveText('1')
  }
}
