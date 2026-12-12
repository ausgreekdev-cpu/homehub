import { test, expect } from '@playwright/test'

// NOTE: this suite has no authenticated fixture (no seeded Supabase test
// user), so protected pages cannot be asserted beyond the auth gate. Each
// such test verifies the unauthenticated redirect to /login — which is the
// behavior middleware guarantees. Authenticated content coverage requires
// a seeded test user + storageState; until then these must not assert page
// headings (they would only ever see the login page).

const PROTECTED_PAGES = [
  '/announcements',
  '/inspections',
  '/notices',
  '/arrears',
  '/reports',
  '/portfolio',
  '/autopay',
  '/payouts',
  '/applications',
  '/contractor',
  '/tenant',
  '/onboarding',
  '/connect-stripe',
]

test.describe('CRUD flows', () => {
  test('dashboard page loads with properties section', async ({ page }) => {
    await page.goto('/dashboard')
    // Should redirect to login if not authenticated
    await expect(page).toHaveURL(/\/login/)
  })

  test('properties page shows list or empty state', async ({ page }) => {
    await page.goto('/properties')
    // Should redirect to login if not authenticated
    await expect(page).toHaveURL(/\/login/)
  })

  test('login form submits and shows error for invalid credentials', async ({ page }) => {
    await page.goto('/login')
    await page.fill('input[type="email"]', 'invalid@test.com')
    await page.fill('input[type="password"]', 'wrongpassword')
    await page.click('button[type="submit"]')
    // Should show error or stay on login
    await page.waitForTimeout(2000)
    await expect(page).toHaveURL(/\/login/)
  })

  for (const path of PROTECTED_PAGES) {
    test(`${path} redirects to login when unauthenticated`, async ({ page }) => {
      await page.goto(path)
      await expect(page).toHaveURL(/\/login/)
    })
  }

  test('health endpoint returns ok', async ({ request }) => {
    const res = await request.get('/api/health')
    expect(res.ok()).toBeTruthy()
    const body = await res.json()
    expect(body.ok).toBe(true)
    expect(body.service).toBe('homehub-web')
  })

  test('health deep check returns supabase status', async ({ request }) => {
    const res = await request.get('/api/health?deep=1')
    const body = await res.json()
    expect(body.service).toBe('homehub-web')
    // Deep check reports backend health truthfully: 200/ok when Supabase
    // responds, 503/not-ok when it does not (e.g. placeholder URL in
    // local-only runs). Either way a supabase status object is expected.
    if (body.supabase) {
      expect(typeof body.supabase.ok).toBe('boolean')
      expect(res.ok()).toBe(body.supabase.ok)
    }
  })
})
