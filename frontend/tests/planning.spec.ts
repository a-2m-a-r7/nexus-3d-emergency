import { test, expect } from '@playwright/test'

test('real alternative routes draw before departure, pause with the clock, and refresh after closure', async ({
  page,
  request,
}) => {
  await request.post('/api/simulation/scenario', { data: { name: 'normal' } })
  await request.put('/api/simulation/config', {
    data: { automatic: false, routePreviewSeconds: 8 },
  })
  await page.goto('/')
  await expect(page.locator('canvas')).toBeVisible()
  await request.post('/api/incidents', {
    data: { node: 98, type: 'medical', severity: 1, service: 20 },
  })
  await request.post('/api/simulation/start')
  const getState = async () => await (await request.get('/api/simulation/state')).json()
  await expect(page.getByTestId('route-search')).toBeVisible()
  await expect(page.getByTestId('route-search')).toHaveAttribute('data-option-count', '4')
  let state = await getState(),
    vehicle = state.vehicles.find((v: { status: string }) => v.status === 'dispatched')
  expect(vehicle).toBeTruthy()
  const start = { x: vehicle.x, z: vehicle.z },
    unit = vehicle.id
  expect(vehicle.progress).toBe(0)
  expect(vehicle.alternatives[0].roads).toEqual(vehicle.roads)
  for (const path of vehicle.alternatives) {
    expect(new Set(path.nodes).size).toBe(path.nodes.length)
    expect(path.roads.every((id: number) => !state.city.roads[id].closed)).toBe(true)
    expect(path.cost).toBeGreaterThanOrEqual(vehicle.routeCost)
    expect(
      path.roads.reduce((cost: number, id: number) => cost + state.city.roads[id].cost, 0),
    ).toBeCloseTo(path.cost, 6)
  }
  await expect
    .poll(
      async () => Number(await page.getByTestId('route-search').getAttribute('data-progress')),
      { timeout: 9000, intervals: [100] },
    )
    .toBe(1)
  await request.post('/api/simulation/pause')
  state = await getState()
  vehicle = state.vehicles.find((v: { id: number }) => v.id === unit)
  expect(vehicle.status).toBe('dispatched')
  expect({ x: vehicle.x, z: vehicle.z }).toEqual(start)
  const frozen = await getState()
  await page.getByRole('button', { name: 'العربية', exact: true }).click()
  await expect(page.getByTestId('route-search')).toContainText('تم اختيار أقصر طريق')
  await page.waitForTimeout(300)
  expect(await getState()).toEqual(frozen)
  await page.screenshot({ path: '../docs/route-comparison-ar.png', fullPage: true })
  await page.locator('.map-panel').screenshot({path:'../docs/route-comparison-map.png'})
  const header = await page.locator('.map-header').boundingBox(), search = await page.getByTestId('route-search').boundingBox()
  expect(search!.y).toBeGreaterThanOrEqual(header!.y + header!.height)
  await page.setViewportSize({width:390,height:844})
  await page.waitForTimeout(500)
  expect(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  await page.locator('.map-panel').screenshot({path:'../docs/route-comparison-mobile.png'})
  await page.setViewportSize({width:1440,height:1000})
  const closed = vehicle.roads[0],
    version = vehicle.routeVersion
  await request.post(`/api/roads/${closed}/close`)
  state = await getState()
  vehicle = state.vehicles.find((v: { id: number }) => v.id === unit)
  expect(vehicle.routeVersion).toBeGreaterThan(version)
  expect(vehicle.alternatives.every((p: { roads: number[] }) => !p.roads.includes(closed))).toBe(
    true,
  )
  expect(vehicle.planningRemaining).toBe(8)
  expect({ x: vehicle.x, z: vehicle.z }).toEqual(start)
  await expect(page.getByTestId('route-search')).toHaveAttribute('data-progress', '0.000')
  await request.post('/api/simulation/speed', { data: { speed: 5 } })
  await request.post('/api/simulation/resume')
  await expect
    .poll(async () => (await getState()).vehicles.find((v: { id: number }) => v.id === unit).status)
    .toBe('en_route')
  await request.post('/api/simulation/pause')
  state = await getState()
  vehicle = state.vehicles.find((v: { id: number }) => v.id === unit)
  expect(vehicle.progress).toBeGreaterThan(0)
  expect(vehicle.roads).not.toContain(closed)
  await expect(page.getByTestId('route-search')).toHaveCount(0)
  expect(state.activity.some((e: { code: string }) => e.code === 'departure')).toBe(true)
  await request.put('/api/simulation/config', { data: { routePreviewSeconds: 4 } })
})
