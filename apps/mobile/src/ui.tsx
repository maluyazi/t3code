import type { ReactNode } from "react";
import {
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
  type TextInputProps,
} from "react-native";
import { colors, type MessageKey } from "@app/ui-core";

export type Palette = (typeof colors)[keyof typeof colors];
export type Styles = ReturnType<typeof createStyles>;
export type Translate = (key: MessageKey) => string;

export function Field({
  label,
  styles,
  ...props
}: Omit<TextInputProps, "style"> & { label: string; styles: Styles }) {
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        style={styles.input}
        placeholderTextColor={styles.subtitle.color}
        {...props}
      />
    </View>
  );
}

export function Button({
  label,
  onPress,
  disabled = false,
  secondary = false,
  styles,
}: {
  label: string;
  onPress(): void;
  disabled?: boolean;
  secondary?: boolean;
  styles: Styles;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      style={[
        styles.button,
        secondary && styles.buttonSecondary,
        disabled && styles.disabled,
      ]}
      onPress={onPress}
      disabled={disabled}
    >
      <Text
        style={[styles.buttonText, secondary && styles.buttonTextSecondary]}
      >
        {label}
      </Text>
    </Pressable>
  );
}

export function Choice({
  label,
  active,
  onPress,
  styles,
}: {
  label: string;
  active: boolean;
  onPress(): void;
  styles: Styles;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      style={[styles.choice, active && styles.choiceActive]}
      onPress={onPress}
    >
      <Text style={[styles.choiceText, active && styles.choiceTextActive]}>
        {label}
      </Text>
    </Pressable>
  );
}

export function Card({
  children,
  styles,
}: {
  children: ReactNode;
  styles: Styles;
}) {
  return <View style={styles.card}>{children}</View>;
}

export function Empty({ label, styles }: { label: string; styles: Styles }) {
  return (
    <View style={[styles.card, styles.empty]}>
      <Text style={styles.subtitle}>{label}</Text>
    </View>
  );
}

export function createStyles(palette: Palette) {
  return StyleSheet.create({
    screen: { flex: 1, backgroundColor: palette.background },
    center: { alignItems: "center", justifyContent: "center" },
    header: {
      flexDirection: "row",
      alignItems: "center",
      gap: 10,
      padding: 20,
      borderBottomWidth: 1,
      borderBottomColor: palette.border,
    },
    logo: {
      width: 30,
      height: 30,
      borderRadius: 9,
      backgroundColor: palette.primary,
      alignItems: "center",
      justifyContent: "center",
    },
    logoText: { color: palette.primaryText, fontSize: 19, fontWeight: "800" },
    brand: { color: palette.text, fontWeight: "700", flex: 1 },
    signOut: { color: palette.textMuted, fontSize: 12 },
    content: { padding: 22, paddingBottom: 40, gap: 16 },
    login: { flexGrow: 1, justifyContent: "center", padding: 28, gap: 20 },
    eyebrow: {
      color: palette.primary,
      fontSize: 10,
      fontWeight: "800",
      letterSpacing: 1.8,
    },
    title: {
      color: palette.text,
      fontSize: 32,
      fontWeight: "800",
      letterSpacing: -1,
    },
    hero: {
      color: palette.text,
      fontSize: 42,
      lineHeight: 48,
      fontWeight: "800",
      letterSpacing: -1.5,
    },
    subtitle: { color: palette.textMuted, fontSize: 14, lineHeight: 21 },
    card: {
      padding: 20,
      borderWidth: 1,
      borderColor: palette.border,
      borderRadius: 16,
      backgroundColor: palette.surface,
      gap: 14,
    },
    cardTitle: { color: palette.text, fontSize: 19, fontWeight: "700" },
    sectionTitle: {
      color: palette.text,
      fontSize: 20,
      fontWeight: "800",
      marginTop: 8,
    },
    row: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 10,
    },
    field: { gap: 8 },
    label: { color: palette.text, fontSize: 12, fontWeight: "700" },
    input: {
      minHeight: 46,
      paddingHorizontal: 14,
      borderWidth: 1,
      borderColor: palette.border,
      borderRadius: 9,
      backgroundColor: palette.background,
      color: palette.text,
    },
    textArea: { minHeight: 100, textAlignVertical: "top", paddingTop: 12 },
    button: {
      minHeight: 44,
      paddingHorizontal: 14,
      borderRadius: 9,
      backgroundColor: palette.primary,
      alignItems: "center",
      justifyContent: "center",
    },
    buttonSecondary: {
      borderWidth: 1,
      borderColor: palette.border,
      backgroundColor: palette.surface,
    },
    buttonText: { color: palette.primaryText, fontWeight: "800", fontSize: 13 },
    buttonTextSecondary: { color: palette.text },
    disabled: { opacity: 0.5 },
    error: {
      color: palette.danger,
      padding: 12,
      borderRadius: 8,
      backgroundColor: palette.surface,
    },
    success: { color: palette.success, fontWeight: "700" },
    danger: { color: palette.danger, fontWeight: "700" },
    badge: { color: palette.primary, fontSize: 12, fontWeight: "800" },
    tabs: {
      flexDirection: "row",
      gap: 3,
      padding: 8,
      borderTopWidth: 1,
      borderTopColor: palette.border,
      backgroundColor: palette.surface,
    },
    tab: {
      flex: 1,
      paddingVertical: 10,
      borderRadius: 8,
      alignItems: "center",
    },
    tabActive: { backgroundColor: palette.surfaceMuted },
    tabText: {
      color: palette.textMuted,
      fontSize: 10,
      fontWeight: "600",
      textAlign: "center",
    },
    tabTextActive: { color: palette.primary },
    choices: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
    choice: {
      paddingHorizontal: 12,
      paddingVertical: 9,
      borderWidth: 1,
      borderColor: palette.border,
      borderRadius: 8,
    },
    choiceActive: {
      borderColor: palette.primary,
      backgroundColor: palette.surfaceMuted,
    },
    choiceText: { color: palette.textMuted, fontSize: 12 },
    choiceTextActive: { color: palette.primary, fontWeight: "700" },
    divider: { height: 1, backgroundColor: palette.border },
    membership: { backgroundColor: "#173c2d", borderColor: "#173c2d" },
    membershipTitle: { color: "#f3fff7", fontSize: 22, fontWeight: "800" },
    membershipText: { color: "#a8bdb1" },
    price: { color: palette.text, fontSize: 28, fontWeight: "800" },
    qr: {
      alignSelf: "center",
      padding: 18,
      borderRadius: 16,
      backgroundColor: "#ffffff",
    },
    result: {
      padding: 18,
      borderRadius: 12,
      gap: 5,
      backgroundColor: palette.surfaceMuted,
    },
    empty: { alignItems: "center", paddingVertical: 32 },
  });
}
