import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "tests/e2e",
  workers: 1,
  reporter: "list",
  use: { baseURL: "http://127.0.0.1:3100", permissions: ["clipboard-read", "clipboard-write"] },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"], ...(process.env.PW_CHANNEL ? { channel: process.env.PW_CHANNEL } : {}), viewport: { width: 1360, height: 900 } } }],
  webServer: [
    { command: "npx tsx tests/fake/gemini.ts", port: 4010, env: { FAKE_PORT: "4010" }, reuseExistingServer: false },
    {
      command: "npm run build && npx next start -p 3100", port: 3100, timeout: 240_000, reuseExistingServer: false,
      env: { GROQ_API_KEY: "test-key", GROQ_BASE_URL: "http://127.0.0.1:4010", RATE_LIMIT_PER_MINUTE: "200" },
    },
  ],
});
