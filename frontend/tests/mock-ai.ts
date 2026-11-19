import type {Page} from '@playwright/test'
// Mocked provider-unavailable boundary for deterministic UI tests; no paid calls.
export async function mockUnavailableAI(page:Page){
 await page.route('**/api/ai/status',route=>route.fulfill({json:{available:true,configured:false}}))
 await page.route('**/api/ai/chat',route=>route.fulfill({status:503,json:{error:{code:'ai_not_configured',message:'Mocked missing key'}}}))
}
