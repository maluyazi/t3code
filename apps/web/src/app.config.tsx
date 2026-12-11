import { baseMessages } from "@app/ui-core";
import { Files, Notifications, Profile, Settings } from "./pages";
import type { WebAppConfig } from "./shell/types";

export const appConfig: WebAppConfig = {
  brandMark: "A",
  messages: baseMessages,
  loginEyebrow: "ONE FOUNDATION · EVERY PLATFORM",
  loginHeadline: "Build what matters. Reuse everything else.",
  loginDescription:
    "Web, desktop and mobile share identity, settings and application logic without sharing a compromised UI.",
  loginFooter: "React · Electron · Expo · Connect",
  defaultEmail: "demo@example.test",
  passwordHint: "Demo password: demo1234",
  defaultEyebrow: "WORKSPACE",
  pages: [
    { id: "profile", labelKey: "profile", icon: "◉", render: () => <Profile /> },
    {
      id: "notifications",
      labelKey: "notifications",
      icon: "◇",
      render: () => <Notifications />,
    },
    { id: "files", labelKey: "files", icon: "▱", render: () => <Files /> },
    {
      id: "settings",
      labelKey: "settings",
      icon: "⚙",
      render: () => <Settings />,
    },
  ],
};
