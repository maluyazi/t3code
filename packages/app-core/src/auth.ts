import { ConnectError } from "@connectrpc/connect";

export interface Account {
  id: string;
  displayName: string;
  phone: string;
  email: string;
  roles: readonly string[];
  createdAt?: Date;
}

export interface Session {
  token: string;
  expiresAt: Date;
  account: Account;
}

export interface AuthApi {
  setToken(token: string | undefined): void;
  sendPhoneCode(phone: string): Promise<void>;
  signInWithPhone(phone: string, code: string): Promise<Session>;
  signInWithPassword(email: string, password: string): Promise<Session>;
  getSession(): Promise<Session>;
  updateProfile(displayName: string): Promise<Account>;
  signOut(): Promise<void>;
}

export type AuthStatus = "restoring" | "anonymous" | "authenticated";
export interface AuthState {
  status: AuthStatus;
  session?: Session;
  error?: string;
}

const SESSION_KEY = "app.session.v1";

export class AuthController {
  private state: AuthState = { status: "restoring" };
  private readonly listeners = new Set<() => void>();

  constructor(
    private readonly api: AuthApi,
    private readonly storage: import("@app/platform").SecureStorage,
  ) {}

  getState = () => this.state;

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  private update(state: AuthState) {
    this.state = state;
    this.listeners.forEach((listener) => listener());
  }

  private async accept(session: Session) {
    this.api.setToken(session.token);
    await this.storage.set(SESSION_KEY, session.token);
    this.update({ status: "authenticated", session });
  }

  async restore() {
    const token = await this.storage.get(SESSION_KEY);
    if (!token) {
      this.update({ status: "anonymous" });
      return;
    }
    this.api.setToken(token);
    try {
      const session = await this.api.getSession();
      this.update({ status: "authenticated", session });
    } catch {
      await this.storage.delete(SESSION_KEY);
      this.api.setToken(undefined);
      this.update({ status: "anonymous" });
    }
  }

  async sendPhoneCode(phone: string) {
    return this.api.sendPhoneCode(phone);
  }

  async signInWithPhone(phone: string, code: string) {
    try {
      await this.accept(await this.api.signInWithPhone(phone, code));
    } catch (error) {
      this.update({ status: "anonymous", error: errorMessage(error) });
      throw error;
    }
  }

  async signInWithPassword(email: string, password: string) {
    try {
      await this.accept(await this.api.signInWithPassword(email, password));
    } catch (error) {
      this.update({ status: "anonymous", error: errorMessage(error) });
      throw error;
    }
  }

  async updateProfile(displayName: string) {
    const account = await this.api.updateProfile(displayName);
    if (this.state.session) {
      this.update({
        status: "authenticated",
        session: { ...this.state.session, account },
      });
    }
    return account;
  }

  async signOut() {
    try {
      await this.api.signOut();
    } finally {
      this.api.setToken(undefined);
      await this.storage.delete(SESSION_KEY);
      this.update({ status: "anonymous" });
    }
  }
}

export function errorMessage(error: unknown) {
  if (error instanceof ConnectError) return error.rawMessage;
  return error instanceof Error ? error.message : "Unexpected error";
}
