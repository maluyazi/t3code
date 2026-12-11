import { createClient } from "@connectrpc/connect";
import { timestampDate } from "@bufbuild/protobuf/wkt";
import { AuthService } from "@app/api/base/auth/v1/auth_pb.ts";
import type { Account, AuthApi, Session } from "./auth";
import { createAuthorizedTransport } from "./transport";

export class RemoteAuthApi implements AuthApi {
  private token: string | undefined;
  private readonly client;

  constructor(baseUrl: string) {
    const transport = createAuthorizedTransport(baseUrl, () => this.token);
    this.client = createClient(AuthService, transport);
  }

  setToken(token: string | undefined) {
    this.token = token;
  }

  getToken = () => this.token;

  async sendPhoneCode(phone: string) {
    await this.client.sendPhoneCode({ phone });
  }

  async signInWithPhone(phone: string, code: string): Promise<Session> {
    const response = await this.client.signInWithPhone({ phone, code });
    return mapSession(response.session);
  }

  async signInWithPassword(email: string, password: string): Promise<Session> {
    const response = await this.client.signInWithPassword({ email, password });
    return mapSession(response.session);
  }

  async getSession(): Promise<Session> {
    const response = await this.client.getSession({});
    return mapSession(response.session);
  }

  async updateProfile(displayName: string): Promise<Account> {
    const response = await this.client.updateProfile({ displayName });
    if (!response.account) {
      throw new Error("Server returned an incomplete account.");
    }
    return mapAccount(response.account);
  }

  async signOut() {
    await this.client.signOut({});
  }
}

function mapAccount(
  account: import("@app/api/base/auth/v1/auth_pb.ts").Account,
): Account {
  return {
    id: account.id,
    displayName: account.displayName,
    phone: account.phone,
    email: account.email,
    roles: account.roles,
    ...(account.createdAt
      ? { createdAt: timestampDate(account.createdAt) }
      : {}),
  };
}

function mapSession(
  session: import("@app/api/base/auth/v1/auth_pb.ts").Session | undefined,
): Session {
  if (!session?.account || !session.expiresAt) {
    throw new Error("Server returned an incomplete session.");
  }
  return {
    token: session.token,
    expiresAt: timestampDate(session.expiresAt),
    account: mapAccount(session.account),
  };
}
