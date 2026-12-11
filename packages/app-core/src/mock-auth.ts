import type { Account, AuthApi, Session } from "./auth";

export const MOCK_CODE = "123456";

export class MockAuthApi implements AuthApi {
  private account: Account = {
    id: "mock-account",
    displayName: "Demo User",
    phone: "13800138000",
    email: "demo@example.test",
    roles: [],
    createdAt: new Date("2026-01-01T00:00:00Z"),
  };

  setToken(): void {}

  async sendPhoneCode(phone: string) {
    if (!isValidPhone(phone)) throw new Error("Enter a valid phone number.");
  }

  async signInWithPhone(phone: string, code: string): Promise<Session> {
    if (!isValidPhone(phone)) throw new Error("Enter a valid phone number.");
    if (code !== MOCK_CODE) throw new Error("Invalid verification code.");
    this.account = { ...this.account, phone };
    return this.session();
  }

  async signInWithPassword(email: string, password: string): Promise<Session> {
    if (email !== "demo@example.test" || password !== "demo1234") {
      throw new Error("Invalid account or password.");
    }
    return this.session();
  }

  async getSession() {
    return this.session();
  }

  async updateProfile(displayName: string) {
    const normalized = displayName.trim();
    if (normalized.length < 2 || normalized.length > 40) {
      throw new Error("Display name must contain 2–40 characters.");
    }
    this.account = { ...this.account, displayName: normalized };
    return this.account;
  }

  async signOut() {}

  private session(): Session {
    return {
      token: "mock-session",
      expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
      account: this.account,
    };
  }
}

export function isValidPhone(phone: string) {
  return /^1[3-9]\d{9}$/.test(phone);
}

export function isValidCode(code: string) {
  return /^\d{6}$/.test(code);
}
