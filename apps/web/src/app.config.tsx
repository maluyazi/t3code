import { lefitMessages } from "@app/lefit-core";
import { Profile, Settings } from "./pages";
import type { WebAppConfig } from "./shell/types";
import { AccessControl, Operations, Orders } from "./lefit/Admin";
import { Bookings } from "./lefit/Bookings";
import {
  LeFitErrorBanner,
  LeFitNoticeBanner,
  LeFitProvider,
} from "./lefit/context";
import { Discover } from "./lefit/Discover";
import { EntryPass } from "./lefit/EntryPass";
import { Membership } from "./lefit/Membership";
import "./lefit/styles.css";

export const appConfig: WebAppConfig = {
  brandMark: "P",
  defaultApiUrl: "http://127.0.0.1:8080",
  messages: lefitMessages,
  loginEyebrow: "PACE FITNESS · MULTI-PLATFORM",
  loginHeadline: "Train on your schedule.",
  loginDescription:
    "Discover studio classes, manage your 30-day store membership, and check in with a rotating dynamic entry pass.",
  loginFooter: "Pace Fitness · Web · Desktop · Mobile",
  defaultEmail: "admin@example.test",
  extraProvider: LeFitProvider,
  renderBanner: () => (
    <>
      <LeFitNoticeBanner />
      <LeFitErrorBanner />
    </>
  ),
  accountSubtitle: (_account, workspaceId, t) =>
    workspaceId === "admin" ? t("admin") : t("member"),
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
      icon: "◫",
      workspace: "member",
      render: () => <Discover />,
    },
    {
      id: "bookings",
      labelKey: "bookings",
      icon: "✓",
      workspace: "member",
      render: () => <Bookings />,
    },
    {
      id: "membership",
      labelKey: "membership",
      icon: "▭",
      workspace: "member",
      render: () => <Membership />,
    },
    {
      id: "entryPass",
      labelKey: "entryPass",
      icon: "▦",
      workspace: "member",
      render: () => <EntryPass />,
    },
    {
      id: "operations",
      labelKey: "operations",
      icon: "◫",
      workspace: "admin",
      render: () => <Operations />,
    },
    {
      id: "orders",
      labelKey: "orders",
      icon: "▭",
      workspace: "admin",
      render: () => <Orders />,
    },
    {
      id: "accessScanner",
      labelKey: "accessScanner",
      icon: "▦",
      workspace: "admin",
      render: () => <AccessControl />,
    },
    {
      id: "profile",
      labelKey: "profile",
      icon: "◉",
      render: () => <Profile />,
    },
    {
      id: "settings",
      labelKey: "settings",
      icon: "⚙",
      render: () => <Settings />,
    },
  ],
};
