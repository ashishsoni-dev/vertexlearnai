import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './e2e/integration',
  testMatch: '**/*.spec.mjs',
  fullyParallel: false,
  retries: 0,
  workers: 1,
  timeout: 120_000,
  expect: { timeout: 15_000 },
  reporter: [['list']],
  outputDir: './test-results/e2e-integration',
  globalSetup: './e2e/integration/global-setup.mjs',
  use: {
    baseURL: 'http://127.0.0.1:5173',
    browserName: 'chromium',
    headless: true,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    video: 'retain-on-failure',
  },
  webServer: {
    command: 'npm run dev -- --host 127.0.0.1 --port 5173',
    url: 'http://127.0.0.1:5173',
    reuseExistingServer: false,
    timeout: 120_000,
    stdout: 'pipe',
    stderr: 'pipe',
    env: { VITE_API_PROXY_TARGET: 'http://127.0.0.1:4000' },
  },
});
