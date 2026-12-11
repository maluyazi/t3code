import { useState } from "react";
import { ScrollView, Text, View } from "react-native";
import type { AuthController } from "@app/core";
import { Button, Choice, Field, type Styles, type Translate } from "./ui";

export function Login({
  auth,
  error,
  styles,
  t,
}: {
  auth: AuthController;
  error: string | undefined;
  styles: Styles;
  t: Translate;
}) {
  const [mode, setMode] = useState<"phone" | "password">("phone");
  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [email, setEmail] = useState("admin@example.test");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);

  async function signIn() {
    setBusy(true);
    try {
      if (mode === "phone") await auth.signInWithPhone(phone, code);
      else await auth.signInWithPassword(email, password);
    } catch {
      // The controller owns the displayed error.
    } finally {
      setBusy(false);
    }
  }

  return (
    <ScrollView
      contentContainerStyle={styles.login}
      keyboardShouldPersistTaps="handled"
    >
      <Text style={styles.eyebrow}>MOVE TOGETHER</Text>
      <Text style={styles.hero}>{t("welcome")}</Text>
      <Text style={styles.subtitle}>{t("mockHint")}</Text>
      <View style={styles.choices}>
        <Choice
          label={t("phone")}
          active={mode === "phone"}
          onPress={() => setMode("phone")}
          styles={styles}
        />
        <Choice
          label={t("password")}
          active={mode === "password"}
          onPress={() => setMode("password")}
          styles={styles}
        />
      </View>
      {mode === "phone" ? (
        <>
          <Field
            label={t("phone")}
            value={phone}
            onChangeText={setPhone}
            placeholder={t("phonePlaceholder")}
            keyboardType="phone-pad"
            styles={styles}
          />
          <Field
            label={t("code")}
            value={code}
            onChangeText={setCode}
            placeholder="123456"
            keyboardType="number-pad"
            maxLength={6}
            styles={styles}
          />
        </>
      ) : (
        <>
          <Field
            label={t("email")}
            value={email}
            onChangeText={setEmail}
            autoCapitalize="none"
            keyboardType="email-address"
            styles={styles}
          />
          <Field
            label={t("password")}
            value={password}
            onChangeText={setPassword}
            secureTextEntry
            styles={styles}
          />
        </>
      )}
      {(error || mode === "password") && (
        <Text style={error ? styles.error : styles.subtitle}>
          {error || "Development admin: operations-password"}
        </Text>
      )}
      <Button
        label={busy ? t("loading") : t("signIn")}
        onPress={() => void signIn()}
        disabled={busy}
        styles={styles}
      />
    </ScrollView>
  );
}
