export const colors = {
  light: {
    background: "#f7f8f5",
    surface: "#ffffff",
    surfaceMuted: "#eef1eb",
    text: "#17201a",
    textMuted: "#667068",
    primary: "#176b47",
    primaryText: "#ffffff",
    border: "#dce3dd",
    danger: "#b42318",
    success: "#18794e",
  },
  dark: {
    background: "#111713",
    surface: "#19211c",
    surfaceMuted: "#222c25",
    text: "#edf3ee",
    textMuted: "#a4b0a7",
    primary: "#77d5a5",
    primaryText: "#10271a",
    border: "#334139",
    danger: "#fda29b",
    success: "#75dfae",
  },
} as const;

export const spacing = { xs: 4, sm: 8, md: 16, lg: 24, xl: 32 } as const;
export const radii = { sm: 6, md: 12, lg: 20, pill: 999 } as const;

export type Locale = "zh-CN" | "en-US";
export type ThemePreference = "light" | "dark" | "system";

const messages = {
  "zh-CN": {
    appName: "应用基础框架",
    welcome: "欢迎回来",
    signIn: "登录",
    signOut: "退出登录",
    phone: "手机号",
    phonePlaceholder: "请输入手机号",
    code: "验证码",
    sendCode: "发送验证码",
    password: "密码",
    email: "账号",
    profile: "个人资料",
    settings: "设置",
    displayName: "显示名称",
    save: "保存",
    saved: "已保存",
    theme: "主题",
    language: "语言",
    light: "浅色",
    dark: "深色",
    system: "跟随系统",
    notifications: "通知",
    noNotifications: "暂无通知",
    files: "文件",
    upload: "上传文件",
    mockHint: "当前使用 Mock Auth，验证码为 123456。",
    loading: "加载中…",
  },
  "en-US": {
    appName: "App Foundation",
    welcome: "Welcome back",
    signIn: "Sign in",
    signOut: "Sign out",
    phone: "Phone",
    phonePlaceholder: "Enter your phone number",
    code: "Verification code",
    sendCode: "Send code",
    password: "Password",
    email: "Account",
    profile: "Profile",
    settings: "Settings",
    displayName: "Display name",
    save: "Save",
    saved: "Saved",
    theme: "Theme",
    language: "Language",
    light: "Light",
    dark: "Dark",
    system: "System",
    notifications: "Notifications",
    noNotifications: "No notifications yet",
    files: "Files",
    upload: "Upload file",
    mockHint: "Mock Auth is active. Use verification code 123456.",
    loading: "Loading…",
  },
} as const;

export type MessageKey = keyof (typeof messages)["en-US"];

export function translate(locale: Locale, key: MessageKey): string {
  return messages[locale][key];
}
