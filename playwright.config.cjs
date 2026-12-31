const { defineConfig } = require('@playwright/test');

const port = 4173;
const baseURL = process.env.SCTMG_BROWSER_URL || `http://127.0.0.1:${port}/starcraft-tmg-dice-calculator/`;
const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE;

module.exports = defineConfig({
  testDir: './tests',
  testMatch: '*.browser.spec.cjs',
  workers: 1,
  timeout: 45000,
  use: {
    baseURL,
    browserName: 'chromium',
    viewport: { width: 1440, height: 960 },
    launchOptions: executablePath ? { executablePath } : {},
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  webServer: process.env.SCTMG_BROWSER_URL ? undefined : {
    command: `node tests/serve-browser.cjs ${port}`,
    url: baseURL,
  },
});
