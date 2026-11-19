import { test, expect } from '@playwright/test'
test('historical replay seeks and plays without mutating the paused live run', async ({
  page,
  request,
}) => {
  await request.post('/api/simulation/scenario', { data: { name: 'normal' } })
  await request.put('/api/simulation/config', {
    data: { automatic: true, interval: 2, startDelay: 1, routePreviewSeconds: 0 },
  })
  await request.post('/api/simulation/speed', { data: { speed: 20 } })
  await request.post('/api/simulation/start')
  await expect
    .poll(async () => (await (await request.get('/api/simulation/state')).json()).time)
    .toBeGreaterThan(12)
  await request.post('/api/simulation/pause')
  const saved = await (await request.get('/api/simulation/state')).json()
  await expect
    .poll(async () => {
      const r = await request.get(`/api/replay/${saved.runId}/meta`)
      return r.ok() ? (await r.json()).lastTick : -1
    })
    .toBe(Math.round(saved.time * 10))
  await request.post('/api/simulation/reset')
  const before = await (await request.get('/api/simulation/state')).json()
  await page.goto('/')
  await page.locator('nav').getByRole('button', { name: 'Historical replay', exact: true }).click()
  await page.getByLabel('Historical run', { exact: true }).selectOption(String(saved.runId))
  await expect(page.getByTestId('replay-scene')).toBeVisible()
  await expect(page.getByTestId('simulation-clock')).toHaveCount(0)
  await page.getByLabel('Replay time', { exact: true }).press('End')
  await expect
    .poll(async () => page.getByLabel('Replay time', { exact: true }).inputValue())
    .toBe(String(Math.round(saved.time * 10) / 10))
  await page.getByLabel('Replay time', { exact: true }).press('Home')
  await page.getByRole('button', { name: 'Play replay', exact: true }).click()
  await expect(page.getByTestId('replay-clock')).not.toContainText('00:00:00 /')
  await page.getByRole('button', { name: 'Pause replay', exact: true }).click()
  await page.getByRole('button', { name: 'العربية', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'فحص تشغيل مسجل', exact: true })).toBeVisible()
  expect(await (await request.get('/api/simulation/state')).json()).toEqual(before)
  await page.screenshot({ path: '../docs/nexus3-replay-ar.png', fullPage: true })
})

test('benchmark and coverage controls use stored results and preserve the live run', async ({
  page,
  request,
}) => {
  await request.post('/api/simulation/reset')
  const before = await (await request.get('/api/simulation/state')).json()
  await page.goto('/')
  await page.locator('nav').getByRole('button', { name: 'Benchmark Lab', exact: true }).click()
  await page.getByLabel('Duration (sim s, 10–600)', { exact: true }).fill('30')
  await page.getByLabel('Seeds (1–10, comma separated)', { exact: true }).fill('42,77')
  await page.getByRole('button', { name: 'Run experiment', exact: true }).click()
  await expect(page.getByTestId('benchmark-results').locator('tbody tr')).toHaveCount(4)
  const downloadPromise = page.waitForEvent('download')
  await page.getByRole('link', { name: 'Download CSV', exact: true }).click()
  expect((await downloadPromise).suggestedFilename()).toBe('nexus-benchmark.csv')
  await page.screenshot({ path: '../docs/nexus3-benchmark-en.png', fullPage: true })
  await page.locator('nav').getByRole('button', { name: 'Station coverage', exact: true }).click()
  await page.getByLabel('Incident samples', { exact: true }).fill('20')
  await page.getByRole('button', { name: 'Run experiment', exact: true }).click()
  await expect(page.getByTestId('coverage-results').locator('tbody tr')).toHaveCount(3)
  await expect(
    page.getByRole('img', { name: 'Frozen graph and proposed station locations' }),
  ).toBeVisible()
  await page.getByLabel('Placement strategy', { exact: true }).selectOption('baseline')
  await page.getByRole('button', { name: 'العربية', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'تغطية المحطات', exact: true })).toBeVisible()
  await page.screenshot({ path: '../docs/nexus3-coverage-ar.png', fullPage: true })
  expect(await (await request.get('/api/simulation/state')).json()).toEqual(before)
  await page.setViewportSize({ width: 390, height: 844 })
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
    .toBeLessThanOrEqual(390)
})

test('explicit offline analysis cites authoritative values without changing simulation', async ({
  page,
  request,
}) => {
  await request.post('/api/simulation/reset')
  const before = await (await request.get('/api/simulation/state')).json()
  await page.goto('/')
  await page.locator('nav').getByRole('button', { name: 'AI assistant', exact: true }).click()
  await page.getByLabel('Local summary only (no provider request)', { exact: true }).check()
  await page
    .getByRole('textbox', { name: 'Ask about this simulation…', exact: true })
    .fill('Explain the recorded pending count')
  await page.getByRole('button', { name: 'Send question', exact: true }).click()
  await expect(page.locator('.message.assistant')).toContainText(
    'Local summary · OpenAI was not used',
  )
  await expect(page.locator('.message.assistant')).toContainText(
    `analytics.pending = ${before.analytics.pending}`,
  )
  expect(await (await request.get('/api/simulation/state')).json()).toEqual(before)
})

test('return status, road traffic event controls and station availability stay authoritative', async ({
  page,
  request,
}) => {
  await request.post('/api/simulation/scenario', { data: { name: 'normal' } })
  await request.put('/api/simulation/config', {
    data: { automatic: false, returnToStation: true, routePreviewSeconds: 0 },
  })
  await request.post('/api/incidents', {
    data: { node: 1, severity: 1, type: 'medical', service: 0.1 },
  })
  await request.post('/api/simulation/speed', { data: { speed: 1 } })
  await request.post('/api/simulation/start')
  await expect
    .poll(async () =>
      (await (await request.get('/api/simulation/state')).json()).vehicles.some(
        (v: { status: string }) => v.status === 'returning',
      ),
    )
    .toBe(true)
  await request.post('/api/simulation/pause')
  await page.goto('/')
  await page.locator('nav').getByRole('button', { name: 'Vehicle management', exact: true }).click()
  await expect(page.locator('main')).toContainText('Returning to station')
  await page.getByRole('button', { name: 'North Medical', exact: true }).click()
  await page.getByLabel('Station accepts returning vehicles', { exact: true }).uncheck()
  await expect
    .poll(
      async () =>
        (await (await request.get('/api/simulation/state')).json()).city.stations[0].available,
    )
    .toBe(false)
  await expect(
    page.getByLabel('Station accepts returning vehicles', { exact: true }),
  ).not.toBeChecked()
  await page.getByLabel('Station accepts returning vehicles', { exact: true }).check()
  await page.locator('nav').getByRole('button', { name: 'Roads & routing', exact: true }).click()
  await page.locator('.road-item').first().getByRole('button').first().click()
  await page.getByLabel('Temporary event duration (sim s)', { exact: true }).fill('10')
  await page.getByRole('button', { name: 'Apply temporary road event', exact: true }).click()
  await expect
    .poll(
      async () => (await (await request.get('/api/simulation/state')).json()).trafficEvents.length,
    )
    .toBe(1)
  await page.getByRole('button', { name: /^End traffic event/ }).click()
  await expect
    .poll(
      async () => (await (await request.get('/api/simulation/state')).json()).trafficEvents.length,
    )
    .toBe(0)
})

test('event history loads older database pages and resets them for a new run', async ({
  page,
  request,
}) => {
  await request.post('/api/simulation/reset')
  for (let n = 0; n < 130; n++)
    await request.post('/api/simulation/speed', { data: { speed: n % 2 ? 1 : 2 } })
  await page.goto('/')
  await page.locator('nav').getByRole('button', { name: 'Activity log', exact: true }).click()
  await expect(page.locator('.events .event')).toHaveCount(100)
  await page.getByRole('button', { name: 'Load older recorded events', exact: true }).click()
  await expect.poll(() => page.locator('.events .event').count()).toBeGreaterThan(100)
  await request.post('/api/simulation/reset')
  await expect.poll(() => page.locator('.events .event').count()).toBeLessThan(10)
})
