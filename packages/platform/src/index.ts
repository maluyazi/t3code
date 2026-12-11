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

export interface NotificationProvider {
  readonly name: string;
  send(recipientId: string, title: string, body: string): Promise<void>;
}

export class InAppNotifications implements NotificationProvider {
  readonly name = "in-app";
  private sequence = 0;
  private readonly listeners = new Set<(notice: AppNotification) => void>();

  async send(recipientId: string, title: string, body: string) {
    const notice = {
      id: `${Date.now()}-${++this.sequence}`,
      recipientId,
      title,
      body,
      read: false,
    };
    this.listeners.forEach((listener) => listener(notice));
  }

  subscribe(listener: (notice: AppNotification) => void) {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }
}

export interface AppNotification {
  id: string;
  recipientId: string;
  title: string;
  body: string;
  read: boolean;
}

export interface Camera {
  scan(signal?: AbortSignal): Promise<string>;
}

export interface PlatformCapabilities {
  storage: SecureStorage;
  notifications: NotificationProvider;
  camera?: Camera;
}
