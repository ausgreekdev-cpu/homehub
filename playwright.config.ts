import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: './tests/e2e',
  timeout: 30000,
  use: {
    baseURL: 'http://localhost:3000',
    headless: true,
  },
  // Auto-start the production server for the suite (CI builds first, then
  // runs `playwright test`). Locally: build once
  // (`pnpm --filter @homehub/web build`) and reuse an already-running
  // server on port 3000 if present.
  webServer: {
    command: 'pnpm --filter @homehub/web start',
    url: 'http://localhost:3000/api/health',
    reuseExistingServer: !process.env.CI,
    timeout: 120000,
  },
})
