import { baseMessages } from "@app/ui-core";
import {
  NotificationsScreen,
  ProfileScreen,
  SettingsScreen,
} from "./shell/AccountScreens";
import type { MobileAppConfig } from "./shell/types";

export const appConfig: MobileAppConfig = {
  brandMark: "A",
  messages: baseMessages,
  defaultEmail: "demo@example.test",
  defaultEyebrow: "PERSONAL WORKSPACE",
  pages: [
    {
      id: "profile",
      labelKey: "profile",
      render: (ctx) => <ProfileScreen {...ctx} />,
    },
    {
      id: "notifications",
      labelKey: "notifications",
      render: (ctx) => <NotificationsScreen {...ctx} />,
    },
    {
      id: "settings",
      labelKey: "settings",
      render: (ctx) => <SettingsScreen {...ctx} />,
    },
  ],
};
