import { useEffect, useMemo, useState, useSyncExternalStore, type Dispatch, type SetStateAction } from "react";
import {
  ActivityIndicator,
  Pressable,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  type TextInputProps,
  useColorScheme,
  View,
} from "react-native";
import * as SecureStore from "expo-secure-store";
import { AuthController, MockAuthApi, NotificationCenter, RemoteAuthApi, type Notice } from "@app/core";
import type { SecureStorage } from "@app/platform";
import { colors, translate, type Locale, type MessageKey } from "@app/ui-core";

const storage: SecureStorage = {
  get: async (key) => (await SecureStore.getItemAsync(key)) ?? undefined,
  set: (key, value) => SecureStore.setItemAsync(key, value),
  delete: (key) => SecureStore.deleteItemAsync(key),
};

export default function App() {
  const systemTheme = useColorScheme() ?? "light";
  const [locale, setLocale] = useState<Locale>("zh-CN");
  const [theme, setTheme] = useState<"light" | "dark" | "system">("system");
  const palette = colors[theme === "system" ? systemTheme : theme];
  const styles = useMemo(() => createStyles(palette), [palette]);
  const t = (key: MessageKey) => translate(locale, key);
  const [auth] = useState(() => {
    const apiUrl = process.env.EXPO_PUBLIC_API_URL;
    return new AuthController(apiUrl ? new RemoteAuthApi(apiUrl) : new MockAuthApi(), storage);
  });
  const [notices] = useState(() => new NotificationCenter());
  const state = useSyncExternalStore(auth.subscribe, auth.getState, auth.getState);
  const [page, setPage] = useState<"profile" | "notifications" | "settings">("profile");

  useEffect(() => { void auth.restore(); }, [auth]);

  if (state.status === "restoring") {
    return <View style={[styles.screen, styles.center]}><ActivityIndicator color={palette.primary} /></View>;
  }

  return (
    <SafeAreaView style={styles.screen}>
      <View style={styles.header}><View style={styles.logo}><Text style={styles.logoText}>A</Text></View><Text style={styles.brand}>{t("appName")}</Text></View>
      {state.status === "anonymous" || !state.session ? (
        <Login auth={auth} error={state.error} styles={styles} t={t} />
      ) : (
        <>
          <ScrollView contentContainerStyle={styles.content}>
            <Text style={styles.eyebrow}>PERSONAL WORKSPACE</Text>
            <Text style={styles.title}>{t(page)}</Text>
            {page === "profile" && <Profile auth={auth} name={state.session.account.displayName} phone={state.session.account.phone} notices={notices} styles={styles} t={t} />}
            {page === "notifications" && <Notifications notices={notices} styles={styles} t={t} />}
            {page === "settings" && <Settings locale={locale} setLocale={setLocale} theme={theme} setTheme={setTheme} styles={styles} t={t} />}
          </ScrollView>
          <View style={styles.tabs}>
            <Tab label={t("profile")} active={page === "profile"} onPress={() => setPage("profile")} styles={styles} />
            <Tab label={t("notifications")} active={page === "notifications"} onPress={() => setPage("notifications")} styles={styles} />
            <Tab label={t("settings")} active={page === "settings"} onPress={() => setPage("settings")} styles={styles} />
          </View>
        </>
      )}
    </SafeAreaView>
  );
}

function Login({ auth, error, styles, t }: { auth: AuthController; error: string | undefined; styles: Styles; t: Translate }) {
  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  async function signIn() {
    setBusy(true);
    try { await auth.signInWithPhone(phone, code); } catch {} finally { setBusy(false); }
  }
  return <ScrollView contentContainerStyle={styles.login} keyboardShouldPersistTaps="handled">
    <Text style={styles.eyebrow}>WELCOME</Text><Text style={styles.hero}>{t("welcome")}</Text>
    <Text style={styles.subtitle}>{t("mockHint")}</Text>
    <Field label={t("phone")} value={phone} onChangeText={setPhone} placeholder={t("phonePlaceholder")} keyboardType="phone-pad" styles={styles} />
    <Field label={t("code")} value={code} onChangeText={setCode} placeholder="123456" keyboardType="number-pad" maxLength={6} styles={styles} />
    {error && <Text style={styles.error} role="alert">{error}</Text>}
    <Button label={busy ? t("loading") : t("signIn")} onPress={signIn} disabled={busy} styles={styles} />
  </ScrollView>;
}

function Profile({ auth, name: initialName, phone, notices, styles, t }: { auth: AuthController; name: string; phone: string; notices: NotificationCenter; styles: Styles; t: Translate }) {
  const [name, setName] = useState(initialName);
  async function save() {
    await auth.updateProfile(name);
    notices.push(t("saved"), t("profile"));
  }
  return <View style={styles.card}><Text style={styles.cardTitle}>{initialName}</Text><Text style={styles.subtitle}>{phone}</Text><Field label={t("displayName")} value={name} onChangeText={setName} styles={styles} /><Button label={t("save")} onPress={save} styles={styles} /></View>;
}

function Notifications({ notices, styles, t }: { notices: NotificationCenter; styles: Styles; t: Translate }) {
  const items = useSyncExternalStore(notices.subscribe, () => notices.snapshot, () => notices.snapshot);
  return <View style={styles.card}>{items.length === 0 ? <Text style={styles.subtitle}>{t("noNotifications")}</Text> : items.map((notice: Notice) => <View key={notice.id} style={styles.notice}><Text style={styles.cardTitle}>{notice.title}</Text><Text style={styles.subtitle}>{notice.body}</Text></View>)}</View>;
}

function Settings({ locale, setLocale, theme, setTheme, styles, t }: { locale: Locale; setLocale: Dispatch<SetStateAction<Locale>>; theme: "light" | "dark" | "system"; setTheme: Dispatch<SetStateAction<"light" | "dark" | "system">>; styles: Styles; t: Translate }) {
  return <View style={styles.card}><Text style={styles.label}>{t("language")}</Text><View style={styles.choices}><Choice label="简体中文" active={locale === "zh-CN"} onPress={() => setLocale("zh-CN")} styles={styles} /><Choice label="English" active={locale === "en-US"} onPress={() => setLocale("en-US")} styles={styles} /></View><Text style={styles.label}>{t("theme")}</Text><View style={styles.choices}><Choice label={t("light")} active={theme === "light"} onPress={() => setTheme("light")} styles={styles} /><Choice label={t("dark")} active={theme === "dark"} onPress={() => setTheme("dark")} styles={styles} /><Choice label={t("system")} active={theme === "system"} onPress={() => setTheme("system")} styles={styles} /></View></View>;
}

function Field({ label, styles, ...props }: Omit<TextInputProps, "style"> & { label: string; styles: Styles }) {
  return <View style={styles.field}><Text style={styles.label}>{label}</Text><TextInput style={styles.input} placeholderTextColor={styles.subtitle.color} {...props} /></View>;
}
function Button({ label, onPress, disabled, styles }: { label: string; onPress(): void; disabled?: boolean; styles: Styles }) {
  return <Pressable accessibilityRole="button" style={[styles.button, disabled && styles.disabled]} onPress={onPress} disabled={disabled}><Text style={styles.buttonText}>{label}</Text></Pressable>;
}
function Tab({ label, active, onPress, styles }: { label: string; active: boolean; onPress(): void; styles: Styles }) {
  return <Pressable accessibilityRole="button" style={[styles.tab, active && styles.tabActive]} onPress={onPress}><Text style={[styles.tabText, active && styles.tabTextActive]}>{label}</Text></Pressable>;
}
function Choice({ label, active, onPress, styles }: { label: string; active: boolean; onPress(): void; styles: Styles }) {
  return <Pressable style={[styles.choice, active && styles.choiceActive]} onPress={onPress}><Text style={[styles.choiceText, active && styles.choiceTextActive]}>{label}</Text></Pressable>;
}

type Styles = ReturnType<typeof createStyles>;
type Translate = (key: MessageKey) => string;

function createStyles(palette: (typeof colors)[keyof typeof colors]) {
  return StyleSheet.create({
    screen: { flex: 1, backgroundColor: palette.background },
    center: { alignItems: "center", justifyContent: "center" },
    header: { flexDirection: "row", alignItems: "center", gap: 10, padding: 20, borderBottomWidth: 1, borderBottomColor: palette.border },
    logo: { width: 30, height: 30, borderRadius: 9, backgroundColor: palette.primary, alignItems: "center", justifyContent: "center" },
    logoText: { color: palette.primaryText, fontSize: 19, fontWeight: "800" },
    brand: { color: palette.text, fontWeight: "700" },
    content: { padding: 24, gap: 16 },
    login: { flexGrow: 1, justifyContent: "center", padding: 28, gap: 20 },
    eyebrow: { color: palette.primary, fontSize: 10, fontWeight: "800", letterSpacing: 1.8 },
    title: { color: palette.text, fontSize: 32, fontWeight: "800", letterSpacing: -1 },
    hero: { color: palette.text, fontSize: 42, lineHeight: 48, fontWeight: "800", letterSpacing: -1.5 },
    subtitle: { color: palette.textMuted, fontSize: 14, lineHeight: 21 },
    card: { padding: 22, borderWidth: 1, borderColor: palette.border, borderRadius: 16, backgroundColor: palette.surface, gap: 18 },
    cardTitle: { color: palette.text, fontSize: 20, fontWeight: "700" },
    field: { gap: 8 },
    label: { color: palette.text, fontSize: 12, fontWeight: "700" },
    input: { minHeight: 46, paddingHorizontal: 14, borderWidth: 1, borderColor: palette.border, borderRadius: 9, backgroundColor: palette.background, color: palette.text },
    button: { minHeight: 46, borderRadius: 9, backgroundColor: palette.primary, alignItems: "center", justifyContent: "center" },
    buttonText: { color: palette.primaryText, fontWeight: "800" },
    disabled: { opacity: 0.5 },
    error: { color: palette.danger },
    tabs: { flexDirection: "row", gap: 5, padding: 10, borderTopWidth: 1, borderTopColor: palette.border, backgroundColor: palette.surface },
    tab: { flex: 1, paddingVertical: 11, borderRadius: 8, alignItems: "center" },
    tabActive: { backgroundColor: palette.surfaceMuted },
    tabText: { color: palette.textMuted, fontSize: 11, fontWeight: "600" },
    tabTextActive: { color: palette.primary },
    choices: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
    choice: { paddingHorizontal: 14, paddingVertical: 10, borderWidth: 1, borderColor: palette.border, borderRadius: 8 },
    choiceActive: { borderColor: palette.primary, backgroundColor: palette.surfaceMuted },
    choiceText: { color: palette.textMuted },
    choiceTextActive: { color: palette.primary, fontWeight: "700" },
    notice: { paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: palette.border, gap: 4 },
  });
}
