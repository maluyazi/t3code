import { lefitMessages } from "@app/lefit-core";
import { ProfileScreen, SettingsScreen } from "./shell/AccountScreens";
import type { MobileAppConfig } from "./shell/types";
import { AccessControl, Operations, Orders } from "./lefit/AdminScreens";
import {
  Bookings,
  Discover,
  EntryPass,
  Membership,
} from "./lefit/MemberScreens";
import { MobileLeFitErrorBanner, MobileLeFitProvider } from "./lefit/context";

export const appConfig: MobileAppConfig = {
  brandMark: "P",
  defaultApiUrl: (os) =>
    os === "android" ? "http://10.0.2.2:8080" : "http://127.0.0.1:8080",
  messages: lefitMessages,
  defaultEmail: "admin@example.test",
  extraProvider: MobileLeFitProvider,
  renderBanner: (ctx) => <MobileLeFitErrorBanner {...ctx} />,
  workspaces: [
    {
      id: "member",
      labelKey: "member",
      eyebrow: "PACE · MEMBER",
      defaultPage: "discover",
      requiredRole: "member",
    },
    {
      id: "admin",
      labelKey: "admin",
      eyebrow: "PACE · OPERATIONS",
      defaultPage: "operations",
      requiredRole: "operations_admin",
    },
  ],
  pages: [
    {
      id: "discover",
      labelKey: "discover",
      workspace: "member",
      render: (ctx) => <Discover {...ctx} />,
    },
    {
      id: "bookings",
      labelKey: "bookings",
      workspace: "member",
      render: (ctx) => <Bookings {...ctx} />,
    },
    {
      id: "membership",
      labelKey: "membership",
      workspace: "member",
      render: (ctx) => <Membership {...ctx} />,
    },
    {
      id: "entryPass",
      labelKey: "entryPass",
      workspace: "member",
      render: (ctx) => <EntryPass {...ctx} />,
    },
    {
      id: "operations",
      labelKey: "operations",
      workspace: "admin",
      render: (ctx) => <Operations {...ctx} />,
    },
    {
      id: "orders",
      labelKey: "orders",
      workspace: "admin",
      render: (ctx) => <Orders {...ctx} />,
    },
    {
      id: "accessScanner",
      labelKey: "accessScanner",
      workspace: "admin",
      render: (ctx) => <AccessControl {...ctx} />,
    },
    {
      id: "profile",
      labelKey: "profile",
      render: (ctx) => <ProfileScreen {...ctx} />,
    },
    {
      id: "settings",
      labelKey: "settings",
      render: (ctx) => <SettingsScreen {...ctx} />,
    },
  ],
};
