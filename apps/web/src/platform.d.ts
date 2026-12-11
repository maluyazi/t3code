import type { SecureStorage } from "@app/platform";

export interface DesktopPlatform {
  storage: SecureStorage;
  platform: "desktop";
  checkForUpdates(): Promise<string>;
}

declare global {
  interface Window {
    appPlatform?: DesktopPlatform;
  }
}

export {};
