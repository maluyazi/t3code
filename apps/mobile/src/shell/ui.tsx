import type { ReactNode } from "react";
import {
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  type TextInputProps,
  View,
} from "react-native";
import { colors, radii, spacing } from "@app/ui-core";

export type Palette = (typeof colors)["light"] | (typeof colors)["dark"];
export type Styles = ReturnType<typeof createStyles>;
export type Translate = (key: string) => string;

export function createStyles(palette: Palette) {
  return StyleSheet.create({
    screen: { flex: 1, backgroundColor: palette.background },
    center: { alignItems: "center", justifyContent: "center" },
    header: {
      flexDirection: "row",
      alignItems: "center",
      gap: 10,
      paddingHorizontal: spacing.lg,
      paddingVertical: spacing.md,
      backgroundColor: palette.surface,
      borderBottomWidth: 1,
      borderBottomColor: palette.border,
    },
    logo: {
      width: 28,
      height: 28,
      borderRadius: 8,
      backgroundColor: palette.primary,
      alignItems: "center",
      justifyContent: "center",
    },
    logoText: {
      color: palette.primaryText,
      fontWeight: "800",
      fontSize: 16,
    },
    brand: {
      flex: 1,
      color: palette.text,
      fontSize: 15,
      fontWeight: "700",
    },
    signOut: {
      color: palette.textMuted,
      fontSize: 13,
      fontWeight: "600",
    },
    content: { padding: spacing.lg, gap: spacing.md },
    login: { padding: spacing.lg, gap: spacing.md },
    eyebrow: {
      color: palette.primary,
      fontSize: 11,
      fontWeight: "800",
      letterSpacing: 1.5,
    },
    hero: { color: palette.text, fontSize: 30, fontWeight: "800" },
    title: { color: palette.text, fontSize: 24, fontWeight: "800" },
    sectionTitle: { color: palette.text, fontSize: 16, fontWeight: "700" },
    subtitle: { color: palette.textMuted, fontSize: 13, lineHeight: 19 },
    card: {
      backgroundColor: palette.surface,
      borderWidth: 1,
      borderColor: palette.border,
      borderRadius: radii.md,
      padding: spacing.md,
      gap: spacing.sm,
    },
    cardTitle: { color: palette.text, fontSize: 16, fontWeight: "700" },
    row: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: spacing.sm,
    },
    field: { gap: 6 },
    label: { color: palette.text, fontSize: 12, fontWeight: "700" },
    input: {
      backgroundColor: palette.background,
      borderWidth: 1,
      borderColor: palette.border,
      borderRadius: radii.sm,
      paddingHorizontal: 12,
      paddingVertical: 10,
      color: palette.text,
      fontSize: 14,
    },
    button: {
      backgroundColor: palette.primary,
      borderRadius: radii.sm,
      paddingHorizontal: 16,
      paddingVertical: 12,
      alignItems: "center",
    },
    buttonSecondary: {
      backgroundColor: palette.surfaceMuted,
      borderWidth: 1,
      borderColor: palette.border,
    },
    buttonDisabled: { opacity: 0.55 },
    buttonText: {
      color: palette.primaryText,
      fontSize: 14,
      fontWeight: "700",
    },
    buttonSecondaryText: { color: palette.text },
    choices: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
    choice: {
      paddingHorizontal: 12,
      paddingVertical: 8,
      borderRadius: radii.pill,
      borderWidth: 1,
      borderColor: palette.border,
      backgroundColor: palette.surface,
    },
    choiceActive: {
      borderColor: palette.primary,
      backgroundColor: palette.primary,
    },
    choiceText: { color: palette.text, fontSize: 12, fontWeight: "700" },
    choiceActiveText: { color: palette.primaryText },
    badge: {
      color: palette.primary,
      fontSize: 12,
      fontWeight: "700",
    },
    success: { color: palette.success, fontSize: 12, fontWeight: "700" },
    danger: { color: palette.danger, fontSize: 12, fontWeight: "700" },
    error: {
      color: palette.danger,
      fontSize: 13,
      padding: 10,
      borderRadius: radii.sm,
      backgroundColor: palette.surfaceMuted,
    },
    empty: {
      padding: spacing.lg,
      alignItems: "center",
      borderWidth: 1,
      borderStyle: "dashed",
      borderColor: palette.border,
      borderRadius: radii.md,
    },
    tabs: {
      flexDirection: "row",
      backgroundColor: palette.surface,
      borderTopWidth: 1,
      borderTopColor: palette.border,
    },
    tab: {
      flex: 1,
      alignItems: "center",
      paddingVertical: 12,
    },
    tabText: { color: palette.textMuted, fontSize: 12, fontWeight: "700" },
    tabActiveText: { color: palette.primary },
    membership: { gap: 4 },
    membershipTitle: { color: palette.text, fontSize: 18, fontWeight: "800" },
    membershipText: { color: palette.textMuted, fontSize: 13 },
    qr: {
      alignItems: "center",
      justifyContent: "center",
      padding: spacing.md,
      backgroundColor: "#ffffff",
      borderRadius: radii.md,
    },
  });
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

export function Field({
  label,
  styles,
  ...props
}: TextInputProps & { label: string; styles: Styles }) {
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <TextInput style={styles.input} {...props} />
    </View>
  );
}

export function Button({
  label,
  onPress,
  disabled,
  secondary,
  styles,
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  secondary?: boolean;
  styles: Styles;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      style={[
        styles.button,
        secondary && styles.buttonSecondary,
        disabled && styles.buttonDisabled,
      ]}
    >
      <Text
        style={[styles.buttonText, secondary && styles.buttonSecondaryText]}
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
  onPress: () => void;
  styles: Styles;
}) {
  return (
    <Pressable
      onPress={onPress}
      style={[styles.choice, active && styles.choiceActive]}
    >
      <Text style={[styles.choiceText, active && styles.choiceActiveText]}>
        {label}
      </Text>
    </Pressable>
  );
}

export function Empty({ label, styles }: { label: string; styles: Styles }) {
  return (
    <View style={styles.empty}>
      <Text style={styles.subtitle}>{label}</Text>
    </View>
  );
}
