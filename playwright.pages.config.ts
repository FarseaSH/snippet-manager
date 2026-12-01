import { defineConfig } from '@playwright/test';
import config from './playwright.config';

const defaultSourceUrl = process.env.APP_TEST_DEFAULT_SOURCE_URL ?? './source/version.json';

export default defineConfig({
  ...config,
  outputDir: `test-results/pages-${process.env.APP_TEST_PORT || '5197'}`,
  metadata: { pagesSource: true, defaultSourceUrl },
  webServer: {
    ...(config.webServer as NonNullable<Exclude<typeof config.webServer, unknown[]>>),
    env: { VITE_PAGES_SOURCE: '1', VITE_DEFAULT_SOURCE_URL: defaultSourceUrl },
  },
});
