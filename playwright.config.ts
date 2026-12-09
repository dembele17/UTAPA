import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir:'./e2e',
  fullyParallel:true,
  workers:2,
  use:{...devices['iPhone 13'],defaultBrowserType:'chromium',baseURL:'http://localhost:3000',reducedMotion:'reduce',trace:'retain-on-failure'},
  webServer:{command:'npm run start -- --hostname 127.0.0.1',url:'http://localhost:3000',timeout:30_000,reuseExistingServer:false},
});
