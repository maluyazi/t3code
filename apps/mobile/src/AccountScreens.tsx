import { useState } from "react";
import { Text, View } from "react-native";
import type { Account, AuthController, NotificationCenter } from "@app/core";
import type { Locale, ThemePreference } from "@app/ui-core";
import type { Dispatch, SetStateAction } from "react";
import { Button, Choice, Field, type Styles, type Translate } from "./ui";

export function Profile({
  account,
  auth,
  notices,
  styles,
  t,
}: {
  account: Account;
  auth: AuthController;
  notices: NotificationCenter;
  styles: Styles;
  t: Translate;
}) {
  const [name, setName] = useState(account.displayName);
  const save = async () => {
    try {
      await auth.updateProfile(name);
      notices.push(t("saved"), t("profile"));
    } catch {
      /* AuthController keeps the current account on failure. */
    }
  };
  return (
    <View style={styles.card}>
      <Text style={styles.cardTitle}>{account.displayName}</Text>
      <Text style={styles.subtitle}>{account.phone || account.email}</Text>
      <Text style={styles.subtitle}>{account.roles.join(" · ")}</Text>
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

export function Settings({
  locale,
  setLocale,
  theme,
  setTheme,
  styles,
  t,
}: {
  locale: Locale;
  setLocale: Dispatch<SetStateAction<Locale>>;
  theme: ThemePreference;
  setTheme: Dispatch<SetStateAction<ThemePreference>>;
  styles: Styles;
  t: Translate;
}) {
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
