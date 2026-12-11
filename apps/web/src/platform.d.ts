import type { SecureStorage } from "@app/platform";

export interface DesktopPlatform {
  storage: SecureStorage;
  platform: "desktop";
  apiUrl?: string;
}

declare global {
  interface Window {
    appPlatform?: DesktopPlatform;
  }
}

export {};
