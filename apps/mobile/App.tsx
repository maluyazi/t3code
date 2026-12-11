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
  LeFitController,
  NotificationCenter,
  RemoteAuthApi,
  RemoteLeFitApi,
} from "@app/core";
import type { SecureStorage } from "@app/platform";
import {
  colors,
  translate,
  type Locale,
  type MessageKey,
  type ThemePreference,
} from "@app/ui-core";
import { Login } from "./src/Login";
import { Bookings, Discover, EntryPass, Membership } from "./src/MemberScreens";
import { AccessControl, Operations, Orders } from "./src/AdminScreens";
import { Profile, Settings } from "./src/AccountScreens";
import { createStyles, Choice } from "./src/ui";

const storage: SecureStorage = {
  get: async (key) => (await SecureStore.getItemAsync(key)) ?? undefined,
  set: (key, value) => SecureStore.setItemAsync(key, value),
  delete: (key) => SecureStore.deleteItemAsync(key),
};

type Workspace = "member" | "admin";
type Page =
  | "discover"
  | "bookings"
  | "membership"
  | "entryPass"
  | "operations"
  | "orders"
  | "accessScanner"
  | "profile"
  | "settings";

export default function App() {
  const systemTheme = useColorScheme() ?? "light";
  const [locale, setLocale] = useState<Locale>("zh-CN");
  const [theme, setTheme] = useState<ThemePreference>("system");
  const palette = colors[theme === "system" ? systemTheme : theme];
  const styles = useMemo(() => createStyles(palette), [palette]);
  const t = (key: MessageKey) => translate(locale, key);
  const [services] = useState(() => {
    const apiUrl =
      process.env.EXPO_PUBLIC_API_URL ||
      (Platform.OS === "android"
        ? "http://10.0.2.2:8080"
        : "http://127.0.0.1:8080");
    const authApi = new RemoteAuthApi(apiUrl);
    const auth = new AuthController(authApi, storage);
    const lefitApi = new RemoteLeFitApi(apiUrl, authApi.getToken);
    return {
      auth,
      lefit: new LeFitController(
        lefitApi,
        () => auth.getState().session?.account,
      ),
      notices: new NotificationCenter(),
    };
  });
  const { auth, lefit, notices } = services;
  const state = useSyncExternalStore(
    auth.subscribe,
    auth.getState,
    auth.getState,
  );
  const business = useSyncExternalStore(
    lefit.subscribe,
    lefit.getState,
    lefit.getState,
  );
  const account = state.session?.account;
  const [workspace, setWorkspace] = useState<Workspace>("member");
  const [page, setPage] = useState<Page>("discover");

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
  useEffect(() => {
    if (!account) return;
    const next: Workspace = account.roles.includes("operations_admin")
      ? "admin"
      : "member";
    setWorkspace(next);
    setPage(next === "admin" ? "operations" : "discover");
  }, [account?.id]);
  useEffect(() => {
    if (account) lefit.refresh().catch(() => undefined);
  }, [account?.id, page, lefit]);

  if (state.status === "restoring")
    return (
      <View style={[styles.screen, styles.center]}>
        <ActivityIndicator color={palette.primary} />
      </View>
    );

  const switchWorkspace = (next: Workspace) => {
    setWorkspace(next);
    setPage(next === "admin" ? "operations" : "discover");
  };
  const signOut = async () => {
    await auth.signOut();
    await lefit.refresh();
  };

  return (
    <SafeAreaView style={styles.screen}>
      <View style={styles.header}>
        <View style={styles.logo}>
          <Text style={styles.logoText}>P</Text>
        </View>
        <Text style={styles.brand}>{t("appName")}</Text>
        {account && (
          <Pressable onPress={() => void signOut()}>
            <Text style={styles.signOut}>{t("signOut")}</Text>
          </Pressable>
        )}
      </View>
      {!account || state.status === "anonymous" ? (
        <Login auth={auth} error={state.error} styles={styles} t={t} />
      ) : (
        <>
          <ScrollView
            contentContainerStyle={styles.content}
            keyboardShouldPersistTaps="handled"
          >
            <Text style={styles.eyebrow}>
              PACE · {workspace === "admin" ? "OPERATIONS" : "MEMBER"}
            </Text>
            <Text style={styles.title}>{t(page)}</Text>
            {account.roles.includes("member") &&
              account.roles.includes("operations_admin") && (
                <View style={styles.choices}>
                  <Choice
                    label={t("member")}
                    active={workspace === "member"}
                    onPress={() => switchWorkspace("member")}
                    styles={styles}
                  />
                  <Choice
                    label={t("admin")}
                    active={workspace === "admin"}
                    onPress={() => switchWorkspace("admin")}
                    styles={styles}
                  />
                </View>
              )}
            {business.error ? (
              <Text style={styles.error} role="alert">
                {business.error}
              </Text>
            ) : null}
            {page === "discover" && (
              <Discover state={business} lefit={lefit} styles={styles} t={t} />
            )}
            {page === "bookings" && (
              <Bookings state={business} lefit={lefit} styles={styles} t={t} />
            )}
            {page === "membership" && (
              <Membership
                state={business}
                lefit={lefit}
                styles={styles}
                t={t}
              />
            )}
            {page === "entryPass" && (
              <EntryPass state={business} lefit={lefit} styles={styles} t={t} />
            )}
            {page === "operations" && (
              <Operations
                state={business}
                lefit={lefit}
                styles={styles}
                t={t}
              />
            )}
            {page === "orders" && (
              <Orders state={business} lefit={lefit} styles={styles} t={t} />
            )}
            {page === "accessScanner" && (
              <AccessControl
                state={business}
                lefit={lefit}
                styles={styles}
                t={t}
              />
            )}
            {page === "profile" && (
              <Profile
                account={account}
                auth={auth}
                notices={notices}
                styles={styles}
                t={t}
              />
            )}
            {page === "settings" && (
              <Settings
                locale={locale}
                setLocale={setLocale}
                theme={theme}
                setTheme={setTheme}
                styles={styles}
                t={t}
              />
            )}
          </ScrollView>
          <View style={styles.tabs}>
            {(workspace === "member"
              ? (["discover", "bookings", "membership", "entryPass"] as const)
              : (["operations", "orders", "accessScanner"] as const)
            ).map((target) => (
              <Pressable
                key={target}
                accessibilityRole="button"
                style={[styles.tab, page === target && styles.tabActive]}
                onPress={() => setPage(target)}
              >
                <Text
                  style={[
                    styles.tabText,
                    page === target && styles.tabTextActive,
                  ]}
                >
                  {t(target)}
                </Text>
              </Pressable>
            ))}
            <Pressable
              accessibilityRole="button"
              style={[styles.tab, page === "profile" && styles.tabActive]}
              onPress={() => setPage("profile")}
            >
              <Text
                style={[
                  styles.tabText,
                  page === "profile" && styles.tabTextActive,
                ]}
              >
                {t("profile")}
              </Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              style={[styles.tab, page === "settings" && styles.tabActive]}
              onPress={() => setPage("settings")}
            >
              <Text
                style={[
                  styles.tabText,
                  page === "settings" && styles.tabTextActive,
                ]}
              >
                {t("settings")}
              </Text>
            </Pressable>
          </View>
        </>
      )}
    </SafeAreaView>
  );
}
