/** 手機 390 行動階段：自己區塊同時有本回合牌與場上怪獸時，兩個區塊都要完整在視窗內（區塊內的牌列可橫捲）。 */
import { expect, test } from '@playwright/test'
import { fetchRoom, gameIdOf, playStep, shot, startGame } from './ui-helpers'

const VIEWPORT = { width: 390, height: 844 }

test('LAYOUT-390 行動階段本回合牌與場上怪獸區塊都在視窗內', async ({ browser }) => {
  test.setTimeout(600_000)
  const pages = await startGame(browser, { viewport: VIEWPORT })
  const [host] = pages
  const gameId = gameIdOf(host)
  const first = await fetchRoom(host.request, gameId)
  const byId = Object.fromEntries(first.playerIds.map((id, i) => [id, pages[i]]))

  for (let step = 0; step < 300; step++) {
    const room = await fetchRoom(host.request, gameId)
    expect(room.status, '整局打完仍沒遇到本回合牌與場上怪獸並存的行動階段').not.toBe('ENDED')
    const actorId = room.playerIds[room.currentPlayerIndex]
    const actor = room.players[actorId]
    if (room.status === 'ACTION' && (actor.currentDrawnCards?.length ?? 0) > 0 && (actor.field?.length ?? 0) > 0) {
      const page = byId[actorId]
      const sections = page.locator('[data-testid="turn-cards-section"], [data-testid="field-cards-section"]')
      await expect(sections.first()).toBeVisible()
      await sections.first().scrollIntoViewIfNeeded()
      await shot(page, 'layout-390-action')
      const boxes = await sections.evaluateAll(els => els.map(el => {
        const r = el.getBoundingClientRect()
        return { id: el.getAttribute('data-testid'), left: Math.round(r.left), right: Math.round(r.right), width: Math.round(r.width) }
      }))
      expect(boxes.map(b => b.id)).toEqual(expect.arrayContaining(['turn-cards-section', 'field-cards-section']))
      for (const box of boxes) {
        expect(box.left, `${box.id} 左緣`).toBeGreaterThanOrEqual(0)
        expect(box.right, `${box.id} 右緣`).toBeLessThanOrEqual(VIEWPORT.width)
        expect(box.width, `${box.id} 寬度`).toBeGreaterThanOrEqual(200)
      }
      const turnCards = await page.locator('[data-testid="turn-cards-section"] [data-testid^="card-compact-"]').evaluateAll(els => els.map(el => {
        const r = el.getBoundingClientRect()
        let row = el.parentElement
        while (row && getComputedStyle(row).overflowX === 'visible') row = row.parentElement
        return {
          left: Math.round(r.left),
          right: Math.round(r.right),
          rowOverflow: row ? row.scrollWidth - row.clientWidth : 0,
          summary: el.querySelector('[data-testid="card-summary"]')?.textContent ?? '',
        }
      }))
      expect(turnCards.length, '本回合牌張數').toBeGreaterThan(0)
      for (const card of turnCards) {
        expect(card.left, '本回合牌左緣').toBeGreaterThanOrEqual(0)
        expect(card.right, '本回合牌右緣').toBeLessThanOrEqual(VIEWPORT.width)
        expect(card.rowOverflow, '本回合牌列需要橫向捲動').toBeLessThanOrEqual(0)
        expect(card.summary.length, '手機卡面摘要').toBeGreaterThan(0)
      }
      await page.locator('[data-testid="turn-cards-section"] [data-testid="card-summary"]').first().click()
      const dialog = page.getByTestId('modal-content')
      await expect(dialog).toBeVisible()
      await shot(page, 'layout-390-card-full-text')
      const dialogBox = await dialog.boundingBox()
      expect(dialogBox!.x, '全文視窗左緣').toBeGreaterThanOrEqual(0)
      expect(dialogBox!.x + dialogBox!.width, '全文視窗右緣').toBeLessThanOrEqual(VIEWPORT.width)
      await page.getByTestId('modal-close-button').click()
      await expect(dialog).toBeHidden()
      break
    }
    await playStep(byId, host.request, gameId)
  }
  await Promise.all(pages.map(page => page.context().close()))
})
