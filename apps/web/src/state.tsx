import { createContext, useContext, useEffect, useMemo, useState, useSyncExternalStore, type ReactNode } from "react";
import { AuthController, MockAuthApi, NotificationCenter, RemoteAuthApi } from "@app/core";
import { BrowserSessionStorage } from "@app/platform";
import { translate, type Locale, type MessageKey, type ThemePreference } from "@app/ui-core";

interface Settings {
  locale: Locale;
  theme: ThemePreference;
}

interface AppContextValue {
  auth: AuthController;
  notices: NotificationCenter;
  settings: Settings;
  setSettings(settings: Settings): void;
  t(key: MessageKey): string;
}

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ children }: { children: ReactNode }) {
  const [settings, setSettings] = useState<Settings>(() => {
    try {
      return { locale: "zh-CN", theme: "system", ...JSON.parse(localStorage.getItem("app.settings") ?? "{}") };
    } catch {
      return { locale: "zh-CN", theme: "system" };
    }
  });
  const [auth] = useState(() => {
    const apiUrl = import.meta.env.VITE_API_URL as string | undefined;
    const api = apiUrl ? new RemoteAuthApi(apiUrl) : new MockAuthApi();
    const storage = window.appPlatform?.storage ?? new BrowserSessionStorage();
    return new AuthController(api, storage);
  });
  const [notices] = useState(() => new NotificationCenter());
  const value = useMemo<AppContextValue>(() => ({
    auth,
    notices,
    settings,
    setSettings,
    t: (key) => translate(settings.locale, key),
  }), [auth, notices, settings]);

  useEffect(() => {
    localStorage.setItem("app.settings", JSON.stringify(settings));
    document.documentElement.lang = settings.locale;
    document.documentElement.dataset.theme = settings.theme;
    document.documentElement.style.colorScheme = settings.theme === "system"
      ? "light dark"
      : settings.theme;
  }, [settings]);

  useEffect(() => {
    void value.auth.restore();
  }, [value.auth]);

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp() {
  const value = useContext(AppContext);
  if (!value) throw new Error("useApp must be used inside AppProvider");
  return value;
}

export function useAuthState() {
  const { auth } = useApp();
  return useSyncExternalStore(auth.subscribe, auth.getState, auth.getState);
}
