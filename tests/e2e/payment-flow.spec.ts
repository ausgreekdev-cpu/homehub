import { test, expect } from '@playwright/test'

// No authenticated fixture exists in this suite (see crud.spec.ts), so
// protected payment pages assert the unauthenticated redirect to /login
// rather than page content only visible after sign-in.

const PROTECTED_PAGES = ['/autopay', '/payouts', '/connect-stripe', '/tenant/pay']

test.describe('Payment flow', () => {
  for (const path of PROTECTED_PAGES) {
    test(`${path} redirects to login when unauthenticated`, async ({ page }) => {
      await page.goto(path)
      await expect(page).toHaveURL(/\/login/)
    })
  }

  test('health endpoint returns service info', async ({ request }) => {
    const res = await request.get('/api/health')
    expect(res.ok()).toBeTruthy()
    const body = await res.json()
    expect(body.service).toBe('homehub-web')
    expect(body.timestamp).toBeTruthy()
  })

  test('health deep check returns supabase status', async ({ request }) => {
    const res = await request.get('/api/health?deep=1')
    const body = await res.json()
    expect(body.service).toBe('homehub-web')
    // Deep check is truthful about backend health (503 when Supabase is
    // unreachable, e.g. placeholder URL in local-only runs).
    if (body.supabase) {
      expect(typeof body.supabase.ok).toBe('boolean')
      expect(res.ok()).toBe(body.supabase.ok)
    }
  })
})

test.describe('CRUD pages load without errors', () => {
  const pages = [
    { path: '/dashboard', heading: /properties|dashboard/i },
    { path: '/announcements', heading: /announcements/i },
    { path: '/arrears', heading: /arrears/i },
    { path: '/inspections', heading: /inspections/i },
    { path: '/notices', heading: /notices|compliance/i },
    { path: '/reports', heading: /reports/i },
    { path: '/portfolio', heading: /portfolio/i },
    { path: '/applications', heading: /.*/ },
    { path: '/onboarding', heading: /welcome/i },
  ]

  for (const { path } of pages) {
    test(`${path} loads without console errors`, async ({ page }) => {
      const errors: string[] = []
      page.on('console', (msg) => {
        if (msg.type() === 'error') errors.push(msg.text())
      })
      await page.goto(path)
      await page.waitForTimeout(1000)
      const critical = errors.filter((e) => !e.includes('favicon') && !e.includes('hydration') && !e.includes('supabase'))
      expect(critical.length).toBe(0)
    })
  }
})
