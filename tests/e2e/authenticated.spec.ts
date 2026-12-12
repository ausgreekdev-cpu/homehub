import { test, expect } from '@playwright/test'

// Authenticated smoke spec. Skipped unless a test user is provisioned via
// env vars (CI secrets E2E_TEST_USER_EMAIL / E2E_TEST_USER_PASSWORD).
// Provisioning: create the user in Supabase Auth (Dashboard → Authentication
// → Users, with email confirmed), optionally add a property_memberships row
// (role landlord) so property-scoped pages render data. The other suites
// remain unauthenticated-only by design (see crud.spec.ts).

const email = process.env.E2E_TEST_USER_EMAIL;
const password = process.env.E2E_TEST_USER_PASSWORD;

test.describe('Authenticated flows', () => {
  test.skip(!email || !password, 'E2E_TEST_USER_EMAIL/PASSWORD not set');

  test('signs in and dashboard loads properties section', async ({ page }) => {
    await page.goto('/login');
    await page.fill('input[type="email"]', email!);
    await page.fill('input[type="password"]', password!);
    await page.click('button[type="submit"]');
    await expect(page).toHaveURL(/\/dashboard/);
    await expect(page.locator('h1')).toContainText('Your properties');
  });
});
