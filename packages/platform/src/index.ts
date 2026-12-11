export interface SecureStorage {
  get(key: string): Promise<string | undefined>;
  set(key: string, value: string): Promise<void>;
  delete(key: string): Promise<void>;
}

export class MemorySecureStorage implements SecureStorage {
  private readonly values = new Map<string, string>();

  async get(key: string) {
    return this.values.get(key);
  }

  async set(key: string, value: string) {
    this.values.set(key, value);
  }

  async delete(key: string) {
    this.values.delete(key);
  }
}

export class BrowserSessionStorage implements SecureStorage {
  async get(key: string) {
    return globalThis.sessionStorage?.getItem(key) ?? undefined;
  }

  async set(key: string, value: string) {
    globalThis.sessionStorage?.setItem(key, value);
  }

  async delete(key: string) {
    globalThis.sessionStorage?.removeItem(key);
  }
}

export interface AppNotification {
  id: string;
  recipientId: string;
  title: string;
  body: string;
  createdAt: Date;
  read: boolean;
}

export interface NotificationProvider {
  readonly name: string;
  readonly configured: boolean;
  send(recipientId: string, title: string, body: string): Promise<void>;
}

export class UnsupportedNotificationProvider implements NotificationProvider {
  readonly configured = false;

  constructor(readonly name: string) {}

  async send(
    _recipientId: string,
    _title: string,
    _body: string,
  ): Promise<void> {
    throw new Error(`Notification provider "${this.name}" is not configured.`);
  }
}

export class InAppNotifications implements NotificationProvider {
  readonly name = "in-app";
  readonly configured = true;
  private sequence = 0;
  private notices: AppNotification[] = [];
  private readonly noticeListeners = new Set<
    (notice: AppNotification) => void
  >();
  private readonly changeListeners = new Set<() => void>();

  get snapshot(): readonly AppNotification[] {
    return this.notices;
  }

  async send(recipientId: string, title: string, body: string) {
    const notice: AppNotification = {
      id: `${Date.now()}-${++this.sequence}`,
      recipientId,
      title,
      body,
      createdAt: new Date(),
      read: false,
    };
    this.notices = [notice, ...this.notices].slice(0, 50);
    this.noticeListeners.forEach((listener) => listener(notice));
    this.changeListeners.forEach((listener) => listener());
  }

  markAllRead() {
    this.notices = this.notices.map((notice) => ({ ...notice, read: true }));
    this.changeListeners.forEach((listener) => listener());
  }

  subscribe(listener: (notice: AppNotification) => void) {
    this.noticeListeners.add(listener);
    return () => {
      this.noticeListeners.delete(listener);
    };
  }

  subscribeChanges(listener: () => void) {
    this.changeListeners.add(listener);
    return () => {
      this.changeListeners.delete(listener);
    };
  }
}

export interface Camera {
  scan(signal?: AbortSignal): Promise<string>;
}

export interface PlatformCapabilities {
  readonly platform: "web" | "desktop" | "mobile";
  readonly apiUrl?: string;
  readonly storage: SecureStorage;
  readonly notifications: InAppNotifications;
  readonly externalNotificationProviders?: readonly NotificationProvider[];
  readonly camera?: Camera;
}
