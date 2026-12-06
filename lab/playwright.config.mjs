// End-to-end tests of the built lab (dist/index.html, the very file that gets published) in the installed
// Microsoft Edge, so no browser download is needed. Run: npm run e2e  (builds first).
import { defineConfig } from '@playwright/test';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export default defineConfig({
  testDir: 'e2e',
  outputDir: join(tmpdir(), 'peak-memory-lab-e2e'),  // run artifacts (traces, .last-run.json) stay out of the project
  timeout: 120_000,
  expect: { timeout: 30_000 },
  workers: 2,
  reporter: [['list']],
  use: { baseURL: 'http://localhost:4174', channel: 'msedge', viewport: { width: 1280, height: 900 }, trace: 'retain-on-failure', acceptDownloads: true },
  webServer: { command: 'npx vite preview --port 4174 --strictPort', url: 'http://localhost:4174', reuseExistingServer: true, timeout: 60_000 },
});
