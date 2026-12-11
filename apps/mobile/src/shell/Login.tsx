import { useState } from "react";
import { ScrollView, Text, View } from "react-native";
import { errorMessage, type AuthController } from "@app/core";
import { Button, Choice, Field, type Styles, type Translate } from "./ui";

export function Login({
  auth,
  error,
  defaultEmail = "demo@example.test",
  styles,
  t,
}: {
  auth: AuthController;
  error: string | undefined;
  defaultEmail?: string;
  styles: Styles;
  t: Translate;
}) {
  const [mode, setMode] = useState<"phone" | "password">("phone");
  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [email, setEmail] = useState(defaultEmail);
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState("");

  async function sendCode() {
    setBusy(true);
    setActionError("");
    try {
      await auth.sendPhoneCode(phone);
    } catch (err) {
      setActionError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function signIn() {
    setBusy(true);
    setActionError("");
    try {
      if (mode === "phone") await auth.signInWithPhone(phone, code);
      else await auth.signInWithPassword(email, password);
    } catch {
      /* AuthController exposes error */
    } finally {
      setBusy(false);
    }
  }

  const displayError = actionError || error;

  return (
    <ScrollView
      contentContainerStyle={styles.login}
      keyboardShouldPersistTaps="handled"
    >
      <Text style={styles.eyebrow}>WELCOME</Text>
      <Text style={styles.hero}>{t("welcome")}</Text>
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
          <Text style={styles.subtitle}>{t("mockHint")}</Text>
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
          <Button
            secondary
            label={t("sendCode")}
            onPress={() => void sendCode()}
            disabled={busy}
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
      {displayError ? <Text style={styles.error}>{displayError}</Text> : null}
      <Button
        label={busy ? t("loading") : t("signIn")}
        onPress={() => void signIn()}
        disabled={busy}
        styles={styles}
      />
    </ScrollView>
  );
}
