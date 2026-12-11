import type { ComponentType, Dispatch, ReactNode, SetStateAction } from "react";
import type { Account, AuthController, NotificationCenter } from "@app/core";
import type { Locale, MessageCatalog, ThemePreference } from "@app/ui-core";
import type { Styles, Translate } from "./ui";

export interface MobileShellContext {
  account: Account;
  auth: AuthController;
  notices: NotificationCenter;
  locale: Locale;
  setLocale: Dispatch<SetStateAction<Locale>>;
  theme: ThemePreference;
  setTheme: Dispatch<SetStateAction<ThemePreference>>;
  workspaceId: string | undefined;
  pageId: string;
  apiUrl: string | undefined;
  getToken: () => string | undefined;
  styles: Styles;
  t: Translate;
}

export interface MobilePageDef {
  id: string;
  labelKey: string;
  workspace?: string;
  render: (ctx: MobileShellContext) => ReactNode;
}

export interface MobileWorkspaceDef {
  id: string;
  labelKey: string;
  eyebrow: string;
  defaultPage: string;
  requiredRole?: string;
}

export interface MobileAppConfig {
  brandMark: string;
  defaultApiUrl?: (platformOS: string) => string;
  messages: MessageCatalog;
  defaultEmail?: string;
  defaultEyebrow?: string;
  workspaces?: readonly MobileWorkspaceDef[];
  pages: readonly MobilePageDef[];
  extraProvider?: ComponentType<{
    apiUrl: string | undefined;
    getToken: () => string | undefined;
    account: Account | undefined;
    workspaceId: string | undefined;
    pageId: string;
    children: ReactNode;
  }>;
  renderBanner?: (ctx: MobileShellContext) => ReactNode;
}
