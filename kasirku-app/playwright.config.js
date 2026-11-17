// @ts-check
const { defineConfig } = require('@playwright/test');

module.exports = defineConfig({
  testDir: './tests',
  timeout: 30_000,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: 'http://localhost:4173',
    viewport: { width: 390, height: 844 }, // ukuran HP
    locale: 'id-ID',
    acceptDownloads: true,
    screenshot: 'only-on-failure',
    video: process.env.CI ? 'retain-on-failure' : 'off',
    // Di komputer sendiri biasanya tidak perlu. Dipakai kalau Chrome terpasang di lokasi khusus.
    launchOptions: process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {},
  },
  webServer: {
    command: 'npx serve www -l 4173 --config ../serve.json --no-clipboard',
    url: 'http://localhost:4173/demo-lama.html',
    reuseExistingServer: !process.env.CI,
    timeout: 30_000,
  },
});
