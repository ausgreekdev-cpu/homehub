import { test, expect } from '@playwright/test'

// No authenticated fixture exists in this suite (see crud.spec.ts), so
// protected pages assert the unauthenticated redirect to /login.

const PROTECTED_PAGES = [
  '/reports',
  '/portfolio',
  '/arrears',
  '/inspections',
  '/notices',
  '/announcements',
  '/tenant',
  '/contractor',
]

test.describe('Core flows', () => {
  test('login page loads', async ({ page }) => {
    await page.goto('/login')
    await expect(page.locator('input[type="email"]')).toBeVisible()
    await expect(page.locator('input[type="password"]')).toBeVisible()
  })

  test('signup page loads', async ({ page }) => {
    await page.goto('/signup')
    await expect(page.locator('h1')).toContainText('Create account')
  })

  test('listings page loads', async ({ page }) => {
    await page.goto('/listings')
    await expect(page.locator('h1')).toContainText('Available Rentals')
  })

  for (const path of PROTECTED_PAGES) {
    test(`${path} redirects to login when unauthenticated`, async ({ page }) => {
      await page.goto(path)
      await expect(page).toHaveURL(/\/login/)
    })
  }
})
