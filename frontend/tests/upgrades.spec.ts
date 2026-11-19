import { test, expect, type Page } from '@playwright/test'
import {mockUnavailableAI} from './mock-ai'
test.beforeEach(async({page})=>mockUnavailableAI(page))
const nav = (page: Page, name: string) =>
  page.locator('nav').getByRole('button', { name, exact: true })
test.describe.configure({ mode: 'serial' })
test('vehicle focus opens the map and disconnection freezes confirmed UI data until reconnect',async({page,request})=>{
 await request.post('/api/simulation/scenario',{data:{name:'normal'}});await request.put('/api/simulation/config',{data:{automatic:false}});await request.post('/api/incidents',{data:{node:98,severity:1,type:'medical',service:20}});await request.post('/api/simulation/start');await expect.poll(async()=>(await(await request.get('/api/vehicles')).json()).some((v:{status:string})=>v.status==='en_route')).toBe(true);await request.post('/api/simulation/pause');let state=await(await request.get('/api/simulation/state')).json();const vehicle=state.vehicles.find((v:{status:string})=>v.status==='en_route')
 await page.goto('/');await nav(page,'Vehicle management').click();await page.locator('.vehicle-card').nth(vehicle.id-1).click();await page.getByRole('button',{name:'Focus on vehicle',exact:true}).click();await expect(page.getByRole('heading',{name:'City operations.'})).toBeVisible();await expect(page.locator('.city-root')).toHaveAttribute('data-focus-target',`${vehicle.x},${vehicle.z}`)
 await page.getByRole('button',{name:'Focus city view',exact:true}).click();await expect(page.getByRole('button',{name:'العربية',exact:true})).toBeInViewport();await page.getByRole('button',{name:'Exit city focus',exact:true}).click()
 await page.getByLabel('Simulation speed').selectOption('5');await page.getByRole('button',{name:'Resume',exact:true}).click();await expect(page.getByRole('button',{name:'Pause',exact:true})).toBeVisible()
 await page.route('**/api/simulation/state',route=>route.abort());await expect(page.locator('.error-banner')).toContainText('Cannot reach the backend');const frozen=await page.getByTestId('simulation-clock').textContent(),metrics=await page.locator('.kpi>strong').allTextContents();state=await(await request.get('/api/simulation/state')).json();await page.waitForTimeout(700);expect(await page.getByTestId('simulation-clock').textContent()).toBe(frozen);expect(await page.locator('.kpi>strong').allTextContents()).toEqual(metrics);expect((await(await request.get('/api/simulation/state')).json()).time).toBeGreaterThan(state.time)
 await page.getByRole('button',{name:'العربية',exact:true}).click();await expect(page.locator('.error-banner')).toContainText('تعذر الاتصال بالمحرك');expect(await page.getByTestId('simulation-clock').textContent()).toBe(frozen)
 await page.unroute('**/api/simulation/state');await expect(page.locator('.error-banner')).toHaveCount(0);await expect.poll(async()=>page.getByTestId('simulation-clock').textContent()).not.toBe(frozen);await page.getByRole('button',{name:'إيقاف مؤقت',exact:true}).click()
})
test('expanded city and persistent Arabic switch preserve a paused selected simulation', async ({
  page,
  request,
}) => {
  await request.post('/api/simulation/scenario', { data: { name: 'normal' } })
  await request.put('/api/simulation/config', { data: { automatic: false } })
  await request.post('/api/incidents', {
    data: {
      type: 'medical',
      node: 98,
      severity: 1,
      description: 'Stable bilingual selection',
      service: 20,
    },
  })
  await request.post('/api/simulation/start')
  await expect
    .poll(async () =>
      (await (await request.get('/api/vehicles')).json()).some(
        (v: { progress: number }) => v.progress > 0,
      ),
    )
    .toBe(true)
  await request.post('/api/simulation/pause')
  await page.goto('/')
  await expect(page.locator('.city-root')).toHaveAttribute('data-node-count', '100')
  await expect(page.locator('.city-root')).toHaveAttribute('data-road-count', '179')
  await expect(page.locator('canvas')).toBeVisible()
  await page.locator('.incident-label').first().click()
  await expect(page.locator('.entity:not(.route-info)')).toContainText('Stable bilingual selection')
  await page.getByRole('button', { name: 'Focus on incident', exact: true }).click()
  const target = await page.locator('.city-root').getAttribute('data-focus-target')
  await page.locator('canvas').evaluate((canvas) => canvas.setAttribute('data-preserved', 'yes'))
  const before = await (await request.get('/api/simulation/state')).json()
  await page.getByRole('button', { name: 'العربية', exact: true }).click()
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl')
  await expect(page.locator('html')).toHaveAttribute('lang', 'ar')
  await expect(page.getByRole('heading', { name: 'عمليات المدينة.' })).toBeVisible()
  await expect(page.locator('.entity:not(.route-info)')).toContainText('Stable bilingual selection')
  await expect(page.locator('.entity:not(.route-info)')).toContainText('في الطريق')
  await expect(page.locator('canvas')).toHaveAttribute('data-preserved', 'yes')
  await expect(page.locator('.city-root')).toHaveAttribute('data-focus-target', target!)
  const after = await (await request.get('/api/simulation/state')).json()
  expect(after).toEqual(before)
  for (const [name, heading] of [
    ['مركز البلاغات', 'جميع البلاغات'],
    ['إدارة المركبات', 'أسطول الاستجابة'],
    ['الطرق والمسارات', 'تخطيط مسار'],
    ['التحليلات', 'مقارنة الاستجابة حسب الحي'],
    ['سجل الأحداث', 'سجل أحداث المحاكاة'],
    ['المساعد الذكي', 'تحليل المحاكاة'],
    ['المساعدة والدليل', 'دليل العرض'],
  ]) {
    await nav(page, name).click()
    await expect(page.getByRole('heading', { name: heading, exact: true })).toBeVisible()
  }
  await nav(page, 'المحاكاة المباشرة').click()
  await page.evaluate(() => window.scrollTo(0, 0))
  await page.screenshot({ path: '../docs/upgrade-arabic.png', fullPage: true })
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  await page.reload()
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl')
  expect((await (await request.get('/api/simulation/state')).json()).runId).toBe(before.runId)
  await page.getByRole('button', { name: 'EN', exact: true }).click()
  await expect(page.locator('html')).toHaveAttribute('dir', 'ltr')
  await page.getByRole('button', { name: 'Resume', exact: true }).click()
  await page.getByRole('button', { name: 'العربية', exact: true }).click()
  await expect
    .poll(async () => (await (await request.get('/api/simulation/state')).json()).time)
    .toBeGreaterThan(before.time)
  expect((await (await request.get('/api/simulation/state')).json()).runId).toBe(before.runId)
  await page.getByRole('button', { name: 'إيقاف مؤقت', exact: true }).click()
})
test('backend routes animate by road IDs, congestion reroutes, and unreachable routes are honest', async ({
  page,
  request,
}) => {
  await request.post('/api/simulation/scenario', { data: { name: 'normal' } })
  await request.put('/api/simulation/config', { data: { automatic: false } })
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto('/')
  await nav(page, 'Roads & routing').click()
  await page.getByLabel('Route origin').selectOption('0')
  await page.getByLabel('Route destination').selectOption('99')
  await page.getByRole('button', { name: 'Calculate route', exact: true }).click()
  const route = (await (await request.get('/api/simulation/state')).json()).lastRoute
  const animation = page.getByTestId('route-animation')
  await expect(animation).toHaveAttribute('data-roads', route.roads.join(','))
  await expect
    .poll(async () => Number(await animation.getAttribute('data-progress')))
    .toBeGreaterThan(0)
  await expect.poll(async () => Number(await animation.getAttribute('data-progress'))).toBe(1)
  await expect(animation).toHaveAttribute('data-visible-points', String(route.nodes.length))
  await page.getByRole('button', { name: `Close road ${route.roads[0]}`, exact: true }).click()
  await expect
    .poll(async () => (await (await request.get('/api/simulation/state')).json()).lastRoute.id)
    .toBeGreaterThan(route.id)
  const reroute = (await (await request.get('/api/simulation/state')).json()).lastRoute
  expect(reroute.reachable).toBe(true)
  expect(reroute.roads).not.toContain(route.roads[0])
  await expect(animation).toHaveAttribute('data-roads', reroute.roads.join(','))
  await page.getByRole('button', { name: `Open road ${route.roads[0]}`, exact: true }).click()
  await page.getByLabel('Route destination').selectOption('1')
  await page.getByRole('button', { name: 'Calculate route', exact: true }).click()
  const initial = (await (await request.get('/api/simulation/state')).json()).lastRoute
  await page.locator('.road-item').first().locator('button').first().click()
  await page.getByLabel('Traffic delay factor', { exact: true }).fill('8')
  await page.getByRole('button', { name: 'Apply traffic factor', exact: true }).click()
  const delayed = (await (await request.get('/api/simulation/state')).json()).lastRoute
  expect(delayed.cost).toBeGreaterThan(initial.cost)
  expect(delayed.roads).not.toContain(0)
  await expect(animation).toHaveAttribute('data-roads', delayed.roads.join(','))
  await page.getByLabel('Scenario preset').selectOption('isolated')
  await page.getByRole('button', { name: 'Load scenario', exact: true }).click()
  await page.getByLabel('Route destination').selectOption('66')
  await page.getByRole('button', { name: 'Calculate route', exact: true }).click()
  await expect(page.locator('.route-result,.stack .notice')).toContainText('No open route')
  await expect(animation).toHaveAttribute('data-point-count', '0')
  expect(errors).toEqual([])
})
test('scenario timeline, read-only history, viewport controls, Arabic errors and mobile UI', async ({
  page,
  request,
}) => {
  await request.post('/api/simulation/scenario', { data: { name: 'simultaneous' } })
  await page.goto('/')
  await page.getByLabel('Simulation speed').selectOption('5')
  await page.getByRole('button', { name: 'Start simulation', exact: true }).click()
  await expect
    .poll(async () => (await (await request.get('/api/analytics')).json()).active)
    .toBeGreaterThan(0)
  await page.getByRole('button', { name: 'Pause', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Resume', exact: true })).toBeVisible()
  await nav(page, 'Activity log').click()
  await page.getByLabel('Activity filter').selectOption('dispatch')
  await page.locator('.events .event').first().click()
  await expect(page.locator('.candidate-list')).toBeVisible()
  const before = await (await request.get('/api/simulation/state')).json()
  await nav(page, 'Analytics').click()
  await page.waitForTimeout(1100)
  await page.getByRole('button', { name: 'Refresh saved records', exact: true }).click()
  await page
    .getByRole('button', { name: `Inspect saved snapshot #${before.runId}`, exact: true })
    .click()
  await expect(page.getByRole('dialog')).toContainText('Read-only saved snapshot')
  expect(await (await request.get('/api/simulation/state')).json()).toEqual(before)
  await page.getByRole('button', { name: 'Close dialog', exact: true }).click()
  await nav(page, 'Live simulation').click()
  await page.getByRole('button', { name: 'Collapse navigation', exact: true }).click()
  await expect(page.locator('.app-shell')).toHaveClass(/nav-collapsed/)
  await page.getByRole('button', { name: 'Hide side panels', exact: true }).click()
  await expect(page.locator('.live-right')).toHaveCount(0)
  await page.getByRole('button', { name: 'Focus city view', exact: true }).click()
  await expect(page.locator('.app-shell')).toHaveClass(/focus-mode/)
  await page.evaluate(() => window.scrollTo(0, 0))
  await page.waitForTimeout(1000)
  await page.screenshot({ path: '../docs/upgrade-city.png', fullPage: true })
  const sample = await page.evaluate(
    () =>
      new Promise<{ frames: number; milliseconds: number }>((resolve) => {
        let start = performance.now(),
          frames = 0
        function frame() {
          frames++
          const elapsed = performance.now() - start
          if (elapsed >= 1000) resolve({ frames, milliseconds: elapsed })
          else requestAnimationFrame(frame)
        }
        requestAnimationFrame(frame)
      }),
  )
  console.log('Expanded-city headless frame sample:', JSON.stringify(sample))
  expect(sample.frames).toBeGreaterThan(5)
  await page.getByRole('button', { name: 'Exit city focus', exact: true }).click()
  await page.getByRole('button', { name: 'Show side panels', exact: true }).click()
  await page.getByRole('button', { name: 'Expand navigation', exact: true }).click()
  await page.getByRole('button', { name: 'العربية', exact: true }).click()
  await page.getByRole('button', { name: 'بلاغ جديد', exact: true }).click()
  await page.getByLabel('مدة الخدمة (ث محاكاة)', { exact: true }).fill('-1')
  await page.getByRole('button', { name: 'إنشاء البلاغ', exact: true }).click()
  await expect(page.getByRole('dialog')).toContainText('طلب غير صالح')
  await page.keyboard.press('Escape')
  expect((await (await request.get('/api/simulation/state')).json()).incidents.length).toBe(
    before.incidents.length,
  )
  await nav(page, 'المساعد الذكي').click()
  await page.getByRole('textbox', { name: 'اسأل عن هذه المحاكاة…' }).fill('اشرح القرار')
  await page.getByRole('button', { name: 'إرسال السؤال', exact: true }).click()
  await expect(page.locator('.message.error')).toContainText(/المساعد غير معدّ|غير متصلة/)
  await nav(page, 'المحاكاة المباشرة').click()
  await page.setViewportSize({ width: 390, height: 844 })
  await page.evaluate(() => window.scrollTo(0, 0))
  await page.screenshot({ path: '../docs/upgrade-mobile-ar.png', fullPage: true })
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  await page.getByRole('button', { name: 'إظهار أو إخفاء قائمة التنقل', exact: true }).click()
  await nav(page, 'المساعدة والدليل').click()
  await expect(page.getByRole('heading', { name: 'دليل العرض', exact: true })).toBeVisible()
})
