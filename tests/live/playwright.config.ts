import { defineConfig, devices } from '@playwright/test'

/**
 * 正式站可玩性驗收，三引擎各跑：單人 1440、單人 390、兩帳號線上（1440＋390）。
 * LIVE_ACCOUNTS_FILE：帳號 JSON 檔路徑，內容 { a: { name, email, password }, b: {...} }。
 * LIVE_OUT：截圖與紀錄輸出資料夾，放在 repo 以外。
 */
export default defineConfig({
  testDir: '.',
  testMatch: '*.live.ts',
  timeout: 1_800_000,
  workers: 1,
  reporter: 'list',
  use: { actionTimeout: 30_000, navigationTimeout: 45_000, reducedMotion: 'reduce' },
  outputDir: process.env.LIVE_OUT ? `${process.env.LIVE_OUT}/results` : undefined,
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
    { name: 'firefox', use: { ...devices['Desktop Firefox'] } },
    { name: 'webkit', use: { ...devices['Desktop Safari'] } },
  ],
})
