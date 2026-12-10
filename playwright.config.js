import { defineConfig } from "@playwright/test";

// The test server gets no API key, so no test can spend money. Runs are stubbed in the browser.
export default defineConfig({
  testDir: "tests",
  use: { baseURL: "http://localhost:3299", channel: "chrome" },
  webServer: { command: "node server.mjs", url: "http://localhost:3299", env: { PORT: "3299", ANTHROPIC_API_KEY: "", HUNTER_API_KEY: "", GMAIL_USER: "", GMAIL_APP_PASSWORD: "", EXA_API_KEY: "" } },
});
