import { defineConfig } from '@playwright/test';
const url = process.env['FINORA_URL'] || 'http://localhost:4291';
export default defineConfig({
  testDir: 'tests',
  timeout: 20000,
  use: {
    actionTimeout: 5000,
    locale: 'es-AR',
    baseURL: url,
    launchOptions: { executablePath: process.env['CHROMIUM_BIN'] },
  },
  webServer: process.env['FINORA_URL']
    ? undefined
    : { command: 'npm start -- --port 4291', url, reuseExistingServer: true },
});
