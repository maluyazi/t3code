let notificationSequence = 0;

export interface Notice {
  id: string;
  title: string;
  body: string;
  createdAt: Date;
  read: boolean;
}

export class NotificationCenter {
  private notices: Notice[] = [];
  private readonly listeners = new Set<() => void>();

  get snapshot() {
    return this.notices;
  }

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  push(title: string, body: string) {
    this.notices = [
      {
        id: `${Date.now()}-${++notificationSequence}`,
        title,
        body,
        createdAt: new Date(),
        read: false,
      },
      ...this.notices,
    ].slice(0, 50);
    this.listeners.forEach((listener) => listener());
  }

  markAllRead() {
    this.notices = this.notices.map((notice) => ({ ...notice, read: true }));
    this.listeners.forEach((listener) => listener());
  }
}
