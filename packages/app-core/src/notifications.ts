import {
  InAppNotifications,
  UnsupportedNotificationProvider,
  type AppNotification,
  type NotificationProvider,
} from "@app/platform";

export type Notice = AppNotification;

export interface ChannelStatus {
  name: string;
  configured: boolean;
}

export class NotificationCenter {
  private readonly inApp: InAppNotifications;
  private readonly channels: Map<string, NotificationProvider>;

  constructor(
    inApp: InAppNotifications = new InAppNotifications(),
    externalProviders: readonly NotificationProvider[] = [
      new UnsupportedNotificationProvider("push"),
      new UnsupportedNotificationProvider("email"),
      new UnsupportedNotificationProvider("marketing-sms"),
    ],
  ) {
    this.inApp = inApp;
    this.channels = new Map<string, NotificationProvider>([
      [inApp.name, inApp],
      ...externalProviders.map(
        (provider) => [provider.name, provider] as const,
      ),
    ]);
  }

  get snapshot(): readonly Notice[] {
    return this.inApp.snapshot;
  }

  subscribe = (listener: () => void) => this.inApp.subscribeChanges(listener);

  push(title: string, body: string, recipientId = "local") {
    void this.inApp.send(recipientId, title, body);
  }

  markAllRead() {
    this.inApp.markAllRead();
  }

  listExternalChannels(): readonly ChannelStatus[] {
    return Array.from(this.channels.values())
      .filter((provider) => provider.name !== this.inApp.name)
      .map((provider) => ({
        name: provider.name,
        configured: provider.configured,
      }));
  }

  async sendVia(
    channelName: string,
    recipientId: string,
    title: string,
    body: string,
  ): Promise<void> {
    const provider = this.channels.get(channelName);
    if (!provider) {
      throw new Error(
        `Notification channel "${channelName}" is not supported.`,
      );
    }
    await provider.send(recipientId, title, body);
  }
}
