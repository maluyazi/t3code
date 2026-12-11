import type { ComponentType, ReactNode } from "react";
import type { Account } from "@app/core";
import type { MessageCatalog } from "@app/ui-core";

export interface WebPageDef {
  id: string;
  labelKey: string;
  icon: string;
  workspace?: string;
  render: () => ReactNode;
}

export interface WebWorkspaceDef {
  id: string;
  labelKey: string;
  eyebrow: string;
  defaultPage: string;
  requiredRole?: string;
}

export interface WebAppConfig {
  brandMark: string;
  defaultApiUrl?: string;
  messages: MessageCatalog;
  loginEyebrow: string;
  loginHeadline: string;
  loginDescription: string;
  loginFooter: string;
  defaultEmail?: string;
  passwordHint?: string;
  defaultEyebrow?: string;
  workspaces?: readonly WebWorkspaceDef[];
  pages: readonly WebPageDef[];
  extraProvider?: ComponentType<{ children: ReactNode }>;
  renderBanner?: () => ReactNode;
  accountSubtitle?: (
    account: Account,
    workspaceId: string | undefined,
    t: (key: string) => string,
  ) => string;
}
