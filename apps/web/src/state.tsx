import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import {
  AuthController,
  MockAuthApi,
  NotificationCenter,
  RemoteAuthApi,
  RemoteFileApi,
  type FileApi,
} from "@app/core";
import {
  BrowserSessionStorage,
  InAppNotifications,
  type PlatformCapabilities,
} from "@app/platform";
import {
  createTranslator,
  type Locale,
  type ThemePreference,
} from "@app/ui-core";
import type { WebAppConfig } from "./shell/types";

interface Settings {
  locale: Locale;
  theme: ThemePreference;
}

export interface ShellNavigationState {
  workspaceId: string | undefined;
  pageId: string;
  setWorkspace(workspaceId: string): void;
  setPage(pageId: string): void;
}

interface AppContextValue {
  config: WebAppConfig;
  platform: PlatformCapabilities;
  apiUrl: string | undefined;
  getToken: () => string | undefined;
  auth: AuthController;
  files: FileApi | undefined;
  notices: NotificationCenter;
  settings: Settings;
  setSettings(settings: Settings): void;
  t(key: string): string;
}

const AppContext = createContext<AppContextValue | null>(null);
const NavigationContext = createContext<ShellNavigationState | null>(null);

export function AppProvider({
  config,
  children,
}: {
  config: WebAppConfig;
  children: ReactNode;
}) {
  const [settings, setSettings] = useState<Settings>(() => {
    try {
      return {
        locale: "zh-CN",
        theme: "system",
        ...JSON.parse(localStorage.getItem("app.settings") ?? "{}"),
      };
    } catch {
      return { locale: "zh-CN", theme: "system" };
    }
  });

  const [services] = useState(() => {
    const apiUrl =
      (import.meta.env.VITE_API_URL as string | undefined) ||
      window.appPlatform?.apiUrl ||
      config.defaultApiUrl ||
      undefined;
    const inApp = new InAppNotifications();
    const platform: PlatformCapabilities = {
      platform: window.appPlatform?.platform ?? "web",
      ...(apiUrl ? { apiUrl } : {}),
      storage: window.appPlatform?.storage ?? new BrowserSessionStorage(),
      notifications: inApp,
    };
    const authApi = apiUrl ? new RemoteAuthApi(apiUrl) : new MockAuthApi();
    const getToken = () =>
      authApi instanceof RemoteAuthApi ? authApi.getToken() : undefined;
    const auth = new AuthController(authApi, platform.storage);
    const files = apiUrl ? new RemoteFileApi(apiUrl, getToken) : undefined;
    const notices = new NotificationCenter(inApp);
    return { platform, apiUrl, getToken, auth, files, notices };
  });

  const translate = useMemo(
    () => createTranslator(config.messages),
    [config.messages],
  );

  const value = useMemo<AppContextValue>(
    () => ({
      config,
      ...services,
      settings,
      setSettings,
      t: (key) => translate(settings.locale, key),
    }),
    [config, services, settings, translate],
  );

  useEffect(() => {
    localStorage.setItem("app.settings", JSON.stringify(settings));
    document.documentElement.lang = settings.locale;
    document.documentElement.dataset.theme = settings.theme;
    document.documentElement.style.colorScheme =
      settings.theme === "system" ? "light dark" : settings.theme;
  }, [settings]);

  useEffect(() => {
    void value.auth.restore();
  }, [value.auth]);

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function NavigationProvider({
  value,
  children,
}: {
  value: ShellNavigationState;
  children: ReactNode;
}) {
  return (
    <NavigationContext.Provider value={value}>
      {children}
    </NavigationContext.Provider>
  );
}

export function useApp() {
  const value = useContext(AppContext);
  if (!value) throw new Error("useApp must be used inside AppProvider");
  return value;
}

export function useShellNavigation() {
  const value = useContext(NavigationContext);
  if (!value) {
    throw new Error("useShellNavigation must be used inside AppShell");
  }
  return value;
}

export function useAuthState() {
  const { auth } = useApp();
  return useSyncExternalStore(auth.subscribe, auth.getState, auth.getState);
}
