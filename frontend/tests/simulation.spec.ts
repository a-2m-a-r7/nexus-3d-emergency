import { test, expect } from '@playwright/test'
import {mockUnavailableAI} from './mock-ai'
test.beforeEach(async({page})=>mockUnavailableAI(page))
test.describe.configure({ mode: 'serial' })
test('3D city, manual incident, live movement, pause, road closure and completion', async ({
  page,
  request,
}) => {
  await request.post('/api/simulation/reset')
  await request.put('/api/simulation/config', { data: { automatic: false } })
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'City operations.' })).toBeVisible()
  await expect(page.locator('canvas')).toBeVisible()
  await expect(page.locator('.scene-error')).toHaveCount(0)
  await page.getByRole('button', { name: 'New incident', exact: true }).click()
  await page.getByLabel('Incident type').selectOption('medical')
  await page.getByLabel('Priority / severity').selectOption('1')
  await page.getByLabel('Intersection', { exact: true }).selectOption('5')
  await page.getByLabel('Service duration').fill('1')
  await page.getByLabel('Description', { exact: true }).fill('Browser integration incident')
  await page.getByRole('button', { name: 'Create incident', exact: true }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect.poll(async () => (await (await request.get('/api/incidents')).json()).length).toBe(1)
  await page.getByRole('button', { name: 'Start simulation', exact: true }).click()
  await expect
    .poll(async () => (await (await request.get('/api/vehicles')).json())[0].progress)
    .toBeGreaterThan(0)
  await page.getByRole('button', { name: 'Pause', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Resume', exact: true })).toBeVisible()
  const paused = await (await request.get('/api/simulation/state')).json()
  await page.waitForTimeout(350)
  expect((await (await request.get('/api/simulation/state')).json()).time).toBe(paused.time)
  await page.locator('.incident-label').first().click()
  await expect(page.locator('.entity:not(.route-info)')).toContainText(
    'Browser integration incident',
  )
  await page.locator('nav').getByRole('button', { name: 'Roads & routing', exact: true }).click()
  await page.getByRole('button', { name: 'Close road 0', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Open road 0', exact: true })).toBeVisible()
  expect((await (await request.get('/api/roads')).json())[0].closed).toBe(true)
  await page.getByLabel('Route origin').selectOption('0')
  await page.getByLabel('Route destination').selectOption('5')
  await page.getByRole('button', { name: 'Calculate route', exact: true }).click()
  await expect(page.locator('.route-result')).toContainText('sim s')
  await page.getByLabel('Simulation speed').selectOption('20')
  await page.getByRole('button', { name: 'Resume', exact: true }).click()
  await expect
    .poll(async () => (await (await request.get('/api/analytics')).json()).resolved, {
      timeout: 10000,
    })
    .toBe(1)
  expect((await (await request.get('/api/analytics')).json()).reroutes).toBeGreaterThan(0)
  await page.getByRole('button', { name: 'Pause', exact: true }).click()
  await page.locator('nav').getByRole('button', { name: 'Incident center', exact: true }).click()
  await page.getByLabel('Search incidents').fill('Browser integration')
  await expect(page.locator('.incident-list')).toContainText(/resolved/i)
  await page.locator('.incident-list .incident-card').click()
  await expect(page.locator('.entity:not(.route-info)')).toContainText(
    'Browser integration incident',
  )
  await page.locator('nav').getByRole('button', { name: 'Vehicle management', exact: true }).click()
  await expect(page.locator('.vehicle-card')).toHaveCount(6)
  await page.locator('.vehicle-card').first().click()
  await expect(page.locator('.entity:not(.route-info)')).toContainText('#1')
  await page.locator('nav').getByRole('button', { name: 'Analytics', exact: true }).click()
  await expect(page.getByRole('img', { name: /incidents resolved/ })).toBeVisible()
  await page.locator('nav').getByRole('button', { name: 'Activity log', exact: true }).click()
  await page.getByLabel('Activity filter').selectOption('resolved')
  await expect(page.locator('.events')).toContainText(/Incident #\d+ resolved/)
  expect(errors).toEqual([])
})
test('automatic generator, AI missing-key handling, reset and responsive layout', async ({
  page,
  request,
}) => {
  await request.post('/api/simulation/reset')
  await page.goto('/')
  await page.getByRole('button', { name: 'Configuration', exact: true }).click()
  await page.getByLabel('Spawn interval').fill('2')
  await page.getByLabel('Initial delay').fill('1')
  await page.getByLabel('Random seed').fill('42')
  await page.getByRole('button', { name: 'Save configuration' }).click()
  const automatic = page.getByLabel('Automatic incidents')
  if (!(await automatic.isChecked())) await automatic.click()
  await expect(automatic).toBeChecked()
  await page.getByLabel('Simulation speed').selectOption('5')
  await page.getByRole('button', { name: 'Start simulation', exact: true }).click()
  await expect
    .poll(async () => (await (await request.get('/api/analytics')).json()).total)
    .toBeGreaterThanOrEqual(2)
  await page.getByRole('button', { name: 'Pause', exact: true }).click()
  await expect(page.locator('.queue .incident-card').first()).toBeVisible()
  await request.post('/api/incidents', {
    data: {
      type: 'medical',
      node: 14,
      severity: 1,
      description: 'Demonstration medical response',
      service: 12,
    },
  })
  await request.post('/api/simulation/resume')
  await expect
    .poll(async () => (await (await request.get('/api/vehicles')).json())[0].incident)
    .toBeGreaterThan(0)
  await request.post('/api/simulation/pause')
  await page.locator('.fleet-item').first().click()
  await page.getByRole('button', { name: 'Reset camera', exact: true }).click()
  await page.waitForTimeout(700)
  await page.evaluate(() => window.scrollTo(0, 0))
  await page.screenshot({ path: '../docs/screenshot-desktop.png', fullPage: true })
  await page.locator('nav').getByRole('button', { name: 'AI assistant', exact: true }).click()
  await page.getByLabel('Ask about this simulation…').fill('Summarize the current state')
  await page.getByRole('button', { name: 'Send question', exact: true }).click()
  await expect(page.locator('.message.error')).toContainText(/not configured|offline/, {
    timeout: 12000,
  })
  await page.locator('nav').getByRole('button', { name: 'Live simulation', exact: true }).click()
  await page.setViewportSize({ width: 390, height: 844 })
  await expect(page.locator('canvas')).toBeVisible()
  await page.evaluate(() => window.scrollTo(0, 0))
  await page.screenshot({ path: '../docs/screenshot-mobile.png', fullPage: true })
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  )
  await page.getByRole('button', { name: 'Toggle navigation' }).click()
  await page.locator('nav').getByRole('button', { name: 'Incident center', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Incident center.' })).toBeVisible()
  await page.getByRole('button', { name: 'Reset simulation', exact: true }).click()
  await expect
    .poll(async () => (await (await request.get('/api/simulation/state')).json()).incidents.length)
    .toBe(0)
})
