import { defineConfig } from "@playwright/test";
import { resolveLocalBrowserExecutable } from "./helpers/browser";

const localBrowser = resolveLocalBrowserExecutable();

export default defineConfig({
  testDir: ".",
  fullyParallel: false,
  workers: 1,
  timeout: 120_000,
  reporter: [["list"]],
  outputDir: "./test-results",
  projects: [
    {
      name: "web",
      testMatch: /web\/.*\.spec\.ts/,
      use: {
        browserName: "chromium",
        ...(localBrowser
          ? { launchOptions: { executablePath: localBrowser } }
          : {}),
        trace: "retain-on-failure",
        screenshot: "only-on-failure",
      },
    },
    {
      name: "desktop",
      testMatch: /desktop\/.*\.spec\.ts/,
      use: {
        trace: "retain-on-failure",
      },
    },
  ],
});
