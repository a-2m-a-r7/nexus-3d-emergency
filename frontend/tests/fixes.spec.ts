import { test, expect, type Page } from '@playwright/test'
import {mockUnavailableAI} from './mock-ai'
test.beforeEach(async({page})=>mockUnavailableAI(page))

async function cyanPixels(page: Page) {
  const png = await page.locator('canvas').screenshot()
  return page.evaluate(async (data) => {
    const img = new Image()
    img.src = 'data:image/png;base64,' + data
    await img.decode()
    const canvas = document.createElement('canvas')
    canvas.width = img.width
    canvas.height = img.height
    const context = canvas.getContext('2d')!
    context.drawImage(img, 0, 0)
    const pixels = context.getImageData(0, 0, img.width, img.height).data
    let count = 0
    for (let i = 0; i < pixels.length; i += 4)
      if (pixels[i] < 120 && pixels[i + 1] > 190 && pixels[i + 2] > 200) count++
    return count
  }, png.toString('base64'))
}

test('vehicle path draws real cyan pixels automatically and survives clearing selection', async ({
  page,
  request,
}) => {
  await request.post('/api/simulation/scenario', { data: { name: 'normal' } })
  await request.put('/api/simulation/config', { data: { automatic: false } })
  await page.goto('/')
  await expect(page.locator('canvas')).toBeVisible()
  await page.waitForTimeout(700)
  const baseline = await cyanPixels(page)
  await request.post('/api/incidents', {
    data: { node: 98, type: 'medical', severity: 1, service: 20 },
  })
  await request.post('/api/simulation/start')
  await expect
    .poll(async () =>
      (await (await request.get('/api/vehicles')).json()).some(
        (v: { status: string }) => v.status === 'en_route',
      ),
    )
    .toBe(true)
  await request.post('/api/simulation/pause')
  const state = await (await request.get('/api/simulation/state')).json()
  const vehicle = state.vehicles.find((v: { status: string }) => v.status === 'en_route')
  const animation = page.getByTestId('route-animation')
  await expect(animation).toHaveAttribute(
    'data-roads',
    vehicle.roads.slice(vehicle.segment).join(','),
  )
  await expect.poll(async () => Number(await animation.getAttribute('data-progress'))).toBe(1)
  expect(await cyanPixels(page)).toBeGreaterThan(baseline + 100)
  await page.locator('.incident-label').first().click()
  await page.locator('canvas').click({ position: { x: 10, y: 10 } })
  await expect(page.locator('.city-root')).toHaveAttribute('data-vehicle-route-count', '1')
  await expect(animation).toHaveAttribute(
    'data-roads',
    vehicle.roads.slice(vehicle.segment).join(','),
  )
  await page.screenshot({ path: '../docs/vehicle-route-fix.png', fullPage: true })
})

test('assistant explains missing credentials and checks server configuration', async ({
  page,
  request,
}) => {
  const status = await (await request.get('/api/ai/status')).json()
  expect(typeof status.available).toBe('boolean')
  expect(typeof status.configured).toBe('boolean')
  expect(Object.keys(status).sort()).toEqual(['available', 'configured'])
  await page.goto('/')
  await page.locator('nav').getByRole('button', { name: 'AI assistant', exact: true }).click()
  await expect(page.getByRole('status')).toContainText('OpenAI needs an API key')
  await expect(page.getByRole('status')).toContainText('.env')
  await page.getByRole('button', { name: 'Check configuration again', exact: true }).click()
  await expect(page.getByRole('status')).toContainText('OpenAI needs an API key')
  await page.getByRole('button', { name: 'العربية', exact: true }).click()
  await expect(page.getByRole('status')).toContainText('OpenAI يحتاج مفتاح API')
})
