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
export type MessageCatalog = Record<Locale, Record<string, string>>;

export const baseMessages = {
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
    markAllRead: "全部已读",
    files: "文件",
    upload: "上传文件",
    noFiles: "暂无文件",
    delete: "删除",
    mockHint: "当前使用 Mock Auth，验证码为 123456。",
    loading: "加载中…",
    profileSubtitle: "你的账号身份在所有已登录终端共享。",
    settingsSubtitle: "偏好设置仅保存在当前设备。",
    languageSubtitle: "选择界面显示语言。",
    themeSubtitle: "跟随系统将自动适配操作系统外观。",
    filesSubtitle: "文件元数据与二进制存储通过统一 Provider 边界访问。",
    filesUnavailable: "当前未连接后端存储服务，配置 API 地址后即可上传文件。",
    channelsTitle: "外部通知通道",
    channelConfigured: "已配置",
    channelUnsupported: "未配置（不支持）",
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
    markAllRead: "Mark all read",
    files: "Files",
    upload: "Upload file",
    noFiles: "No files yet",
    delete: "Delete",
    mockHint: "Mock Auth is active. Use verification code 123456.",
    loading: "Loading…",
    profileSubtitle: "Your identity is shared across every signed-in surface.",
    settingsSubtitle: "Preferences are local to this device.",
    languageSubtitle: "Choose the interface language.",
    themeSubtitle: "System follows your operating system.",
    filesSubtitle:
      "Metadata and binary storage stay behind one provider boundary.",
    filesUnavailable:
      "File storage is unavailable without a configured API endpoint.",
    channelsTitle: "External notification channels",
    channelConfigured: "Configured",
    channelUnsupported: "Not configured (unsupported)",
  },
} as const satisfies MessageCatalog;

export type BaseMessageKey = keyof (typeof baseMessages)["en-US"];
export type MessageKey = BaseMessageKey;

export function extendMessages<
  const Base extends MessageCatalog,
  const Extra extends MessageCatalog,
>(base: Base, extra: Extra) {
  return {
    "zh-CN": { ...base["zh-CN"], ...extra["zh-CN"] },
    "en-US": { ...base["en-US"], ...extra["en-US"] },
  } as {
    "zh-CN": Omit<Base["zh-CN"], keyof Extra["zh-CN"]> & Extra["zh-CN"];
    "en-US": Omit<Base["en-US"], keyof Extra["en-US"]> & Extra["en-US"];
  };
}

export function createTranslator<T extends MessageCatalog>(catalog: T) {
  return (locale: Locale, key: keyof T["en-US"] & string): string =>
    catalog[locale][key] ?? catalog["en-US"][key] ?? key;
}

export const translate = createTranslator(baseMessages);
