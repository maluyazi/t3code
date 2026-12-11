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
  LeFitController,
  NotificationCenter,
  RemoteAuthApi,
  RemoteLeFitApi,
} from "@app/core";
import { BrowserSessionStorage } from "@app/platform";
import {
  translate,
  type Locale,
  type MessageKey,
  type ThemePreference,
} from "@app/ui-core";

interface Settings {
  locale: Locale;
  theme: ThemePreference;
}

interface AppContextValue {
  auth: AuthController;
  lefit: LeFitController;
  notices: NotificationCenter;
  settings: Settings;
  setSettings(settings: Settings): void;
  t(key: MessageKey): string;
}

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ children }: { children: ReactNode }) {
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
      "http://127.0.0.1:8080";
    const authApi = new RemoteAuthApi(apiUrl);
    const lefitApi = new RemoteLeFitApi(apiUrl, authApi.getToken);
    const storage = window.appPlatform?.storage ?? new BrowserSessionStorage();
    const auth = new AuthController(authApi, storage);
    return {
      auth,
      lefit: new LeFitController(
        lefitApi,
        () => auth.getState().session?.account,
      ),
      notices: new NotificationCenter(),
    };
  });
  const value = useMemo<AppContextValue>(
    () => ({
      ...services,
      settings,
      setSettings,
      t: (key) => translate(settings.locale, key),
    }),
    [services, settings],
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

export function useApp() {
  const value = useContext(AppContext);
  if (!value) throw new Error("useApp must be used inside AppProvider");
  return value;
}

export function useAuthState() {
  const { auth } = useApp();
  return useSyncExternalStore(auth.subscribe, auth.getState, auth.getState);
}

export function useLeFitState() {
  const { lefit } = useApp();
  return useSyncExternalStore(lefit.subscribe, lefit.getState, lefit.getState);
}
