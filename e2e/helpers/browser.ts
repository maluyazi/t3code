import fs from "node:fs";

const CANDIDATES: Record<string, string[]> = {
  win32: [
    "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
    "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
  ],
  darwin: [
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
  ],
  linux: [
    "/usr/bin/google-chrome",
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
  ],
};

export function resolveLocalBrowserExecutable(): string | undefined {
  if (
    process.env.E2E_BROWSER_PATH &&
    fs.existsSync(process.env.E2E_BROWSER_PATH)
  ) {
    return process.env.E2E_BROWSER_PATH;
  }
  const list = CANDIDATES[process.platform] ?? [];
  return list.find((candidate) => fs.existsSync(candidate));
}
