import { useEffect, useState, useSyncExternalStore } from "react";
import { Text, View } from "react-native";
import type { MobileShellContext } from "./types";
import { Button, Choice, Empty, Field } from "./ui";

export function ProfileScreen({
  account,
  auth,
  notices,
  styles,
  t,
}: MobileShellContext) {
  const [name, setName] = useState(account.displayName);

  useEffect(() => {
    setName(account.displayName);
  }, [account.displayName]);

  const save = async () => {
    try {
      await auth.updateProfile(name);
      notices.push(t("saved"), t("profile"));
    } catch {
      /* AuthController keeps current account on failure. */
    }
  };

  return (
    <View style={styles.card}>
      <Text style={styles.cardTitle}>{account.displayName}</Text>
      <Text style={styles.subtitle}>{account.phone || account.email}</Text>
      {account.roles.length > 0 && (
        <Text style={styles.subtitle}>{account.roles.join(" · ")}</Text>
      )}
      <Field
        label={t("displayName")}
        value={name}
        onChangeText={setName}
        styles={styles}
      />
      <Button label={t("save")} onPress={() => void save()} styles={styles} />
    </View>
  );
}

export function NotificationsScreen({
  notices,
  styles,
  t,
}: MobileShellContext) {
  const items = useSyncExternalStore(
    notices.subscribe,
    () => notices.snapshot,
    () => notices.snapshot,
  );
  const channels = notices.listExternalChannels();

  return (
    <>
      {items.length === 0 ? (
        <Empty label={t("noNotifications")} styles={styles} />
      ) : (
        <View style={styles.card}>
          {items.map((item) => (
            <View key={item.id}>
              <Text style={styles.cardTitle}>{item.title}</Text>
              <Text style={styles.subtitle}>{item.body}</Text>
            </View>
          ))}
          <Button
            secondary
            label={t("markAllRead")}
            onPress={() => notices.markAllRead()}
            styles={styles}
          />
        </View>
      )}
      <View style={styles.card}>
        <Text style={styles.cardTitle}>{t("channelsTitle")}</Text>
        {channels.map((channel) => (
          <Text key={channel.name} style={styles.subtitle}>
            {channel.name}:{" "}
            {channel.configured
              ? t("channelConfigured")
              : t("channelUnsupported")}
          </Text>
        ))}
      </View>
    </>
  );
}

export function SettingsScreen({
  locale,
  setLocale,
  theme,
  setTheme,
  styles,
  t,
}: MobileShellContext) {
  return (
    <View style={styles.card}>
      <Text style={styles.cardTitle}>{t("language")}</Text>
      <View style={styles.choices}>
        <Choice
          label="简体中文"
          active={locale === "zh-CN"}
          onPress={() => setLocale("zh-CN")}
          styles={styles}
        />
        <Choice
          label="English"
          active={locale === "en-US"}
          onPress={() => setLocale("en-US")}
          styles={styles}
        />
      </View>
      <Text style={styles.cardTitle}>{t("theme")}</Text>
      <View style={styles.choices}>
        <Choice
          label={t("light")}
          active={theme === "light"}
          onPress={() => setTheme("light")}
          styles={styles}
        />
        <Choice
          label={t("dark")}
          active={theme === "dark"}
          onPress={() => setTheme("dark")}
          styles={styles}
        />
        <Choice
          label={t("system")}
          active={theme === "system"}
          onPress={() => setTheme("system")}
          styles={styles}
        />
      </View>
    </View>
  );
}
