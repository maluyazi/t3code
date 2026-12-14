import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import {
  ActivityIndicator,
  Platform,
  Pressable,
  SafeAreaView,
  ScrollView,
  Text,
  useColorScheme,
  View,
} from "react-native";
import * as SecureStore from "expo-secure-store";
import {
  AuthController,
  MockAuthApi,
  NotificationCenter,
  RemoteAuthApi,
} from "@app/core";
import { InAppNotifications, type SecureStorage } from "@app/platform";
import {
  colors,
  createTranslator,
  type Locale,
  type ThemePreference,
} from "@app/ui-core";
import { Login } from "./Login";
import type { MobileAppConfig, MobileShellContext } from "./types";
import { Choice, createStyles } from "./ui";

const storage: SecureStorage = {
  get: async (key) => (await SecureStore.getItemAsync(key)) ?? undefined,
  set: (key, value) => SecureStore.setItemAsync(key, value),
  delete: (key) => SecureStore.deleteItemAsync(key),
};

export function MobileShell({ config }: { config: MobileAppConfig }) {
  const systemTheme = useColorScheme() ?? "light";
  const [locale, setLocale] = useState<Locale>("zh-CN");
  const [theme, setTheme] = useState<ThemePreference>("system");
  const palette = colors[theme === "system" ? systemTheme : theme];
  const styles = useMemo(() => createStyles(palette), [palette]);
  const translate = useMemo(
    () => createTranslator(config.messages),
    [config.messages],
  );
  const t = (key: string) => translate(locale, key);

  const [services] = useState(() => {
    const apiUrl =
      process.env.EXPO_PUBLIC_API_URL ||
      config.defaultApiUrl?.(Platform.OS) ||
      undefined;
    const authApi = apiUrl ? new RemoteAuthApi(apiUrl) : new MockAuthApi();
    const getToken = () =>
      authApi instanceof RemoteAuthApi ? authApi.getToken() : undefined;
    const auth = new AuthController(authApi, storage);
    const notices = new NotificationCenter(new InAppNotifications());
    return { apiUrl, getToken, auth, notices };
  });

  const { apiUrl, getToken, auth, notices } = services;
  const state = useSyncExternalStore(
    auth.subscribe,
    auth.getState,
    auth.getState,
  );
  const account = state.session?.account;

  const availableWorkspaces = useMemo(() => {
    if (!config.workspaces || config.workspaces.length === 0) return [];
    if (!account) return config.workspaces;
    const matched = config.workspaces.filter(
      (workspace) =>
        !workspace.requiredRole ||
        account.roles.includes(workspace.requiredRole),
    );
    return matched.length > 0 ? matched : [config.workspaces[0]!];
  }, [account, config.workspaces]);

  const [nav, setNav] = useState<{
    accountId?: string | undefined;
    workspaceId?: string | undefined;
    pageId?: string | undefined;
  }>({});

  const scopedNav = nav.accountId === account?.id ? nav : {};
  const activeWorkspace =
    availableWorkspaces.find((item) => item.id === scopedNav.workspaceId) ??
    availableWorkspaces[0];
  const workspaceId = activeWorkspace?.id;

  const visiblePages = useMemo(
    () =>
      config.pages.filter(
        (item) => !item.workspace || item.workspace === workspaceId,
      ),
    [config.pages, workspaceId],
  );
  const activePage =
    visiblePages.find((item) => item.id === scopedNav.pageId) ??
    visiblePages.find((item) => item.id === activeWorkspace?.defaultPage) ??
    visiblePages[0];
  const pageId =
    activePage?.id ??
    activeWorkspace?.defaultPage ??
    config.pages[0]?.id ??
    "profile";

  useEffect(() => {
    void auth.restore();
  }, [auth]);

  useEffect(() => {
    void storage.get("app.locale").then((value) => {
      if (value === "zh-CN" || value === "en-US") setLocale(value);
    });
    void storage.get("app.theme").then((value) => {
      if (value === "light" || value === "dark" || value === "system")
        setTheme(value);
    });
  }, []);

  useEffect(() => {
    void storage.set("app.locale", locale);
  }, [locale]);

  useEffect(() => {
    void storage.set("app.theme", theme);
  }, [theme]);

  if (state.status === "restoring") {
    return (
      <View style={[styles.screen, styles.center]}>
        <ActivityIndicator color={palette.primary} />
      </View>
    );
  }

  const ExtraProvider = config.extraProvider;
  const ctx: MobileShellContext | undefined = account
    ? {
        account,
        auth,
        notices,
        locale,
        setLocale,
        theme,
        setTheme,
        workspaceId,
        pageId: activePage?.id ?? pageId,
        apiUrl,
        getToken,
        styles,
        t,
      }
    : undefined;

  const body = (
    <SafeAreaView style={styles.screen}>
      <View style={styles.header}>
        <View style={styles.logo}>
          <Text style={styles.logoText}>{config.brandMark}</Text>
        </View>
        <Text style={styles.brand}>{t("appName")}</Text>
        {account && (
          <Pressable onPress={() => void auth.signOut()}>
            <Text style={styles.signOut}>{t("signOut")}</Text>
          </Pressable>
        )}
      </View>
      {!ctx || state.status === "anonymous" ? (
        <Login
          auth={auth}
          error={state.error}
          defaultEmail={config.defaultEmail}
          styles={styles}
          t={t}
        />
      ) : (
        <>
          <ScrollView
            contentContainerStyle={styles.content}
            keyboardShouldPersistTaps="handled"
          >
            <Text style={styles.eyebrow}>
              {activeWorkspace?.eyebrow ??
                config.defaultEyebrow ??
                "PERSONAL WORKSPACE"}
            </Text>
            <Text style={styles.title}>
              {activePage ? t(activePage.labelKey) : ""}
            </Text>
            {availableWorkspaces.length > 1 && (
              <View style={styles.choices}>
                {availableWorkspaces.map((workspace) => (
                  <Choice
                    key={workspace.id}
                    label={t(workspace.labelKey)}
                    active={workspace.id === workspaceId}
                    onPress={() => {
                      setNav({
                        accountId: account?.id,
                        workspaceId: workspace.id,
                        pageId: workspace.defaultPage,
                      });
                    }}
                    styles={styles}
                  />
                ))}
              </View>
            )}
            {config.renderBanner?.(ctx)}
            {activePage?.render(ctx)}
          </ScrollView>
          <View style={styles.tabs}>
            {visiblePages.map((item) => (
              <Pressable
                key={item.id}
                onPress={() =>
                  setNav({
                    accountId: account?.id,
                    workspaceId,
                    pageId: item.id,
                  })
                }
                style={styles.tab}
              >
                <Text
                  style={[
                    styles.tabText,
                    item.id === activePage?.id && styles.tabActiveText,
                  ]}
                  numberOfLines={1}
                >
                  {t(item.labelKey)}
                </Text>
              </Pressable>
            ))}
          </View>
        </>
      )}
    </SafeAreaView>
  );

  return ExtraProvider ? (
    <ExtraProvider
      apiUrl={apiUrl}
      getToken={getToken}
      account={account}
      workspaceId={workspaceId}
      pageId={activePage?.id ?? pageId}
    >
      {body}
    </ExtraProvider>
  ) : (
    body
  );
}
