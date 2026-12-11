import { createClient } from "@connectrpc/connect";
import { createConnectTransport } from "@connectrpc/connect-web";
import { timestampDate } from "@bufbuild/protobuf/wkt";
import { AuthService } from "@app/api/base/auth/v1/auth_pb.ts";
import type { Account, AuthApi, Session } from "./auth";

export class RemoteAuthApi implements AuthApi {
  private token: string | undefined;
  private readonly client;

  constructor(baseUrl: string) {
    const transport = createConnectTransport({
      baseUrl,
      useBinaryFormat: false,
      interceptors: [
        (next) => (request) => {
          if (this.token)
            request.header.set("authorization", `Bearer ${this.token}`);
          return next(request);
        },
      ],
    });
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
    return mapSession(await this.client.signInWithPhone({ phone, code }));
  }

  async signInWithPassword(email: string, password: string): Promise<Session> {
    return mapSession(
      await this.client.signInWithPassword({ email, password }),
    );
  }

  async getSession(): Promise<Session> {
    return mapSession(await this.client.getSession({}));
  }

  async updateProfile(displayName: string): Promise<Account> {
    return mapAccount(await this.client.updateProfile({ displayName }));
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
  session: import("@app/api/base/auth/v1/auth_pb.ts").Session,
): Session {
  if (!session.account || !session.expiresAt)
    throw new Error("Server returned an incomplete session.");
  return {
    token: session.token,
    expiresAt: timestampDate(session.expiresAt),
    account: mapAccount(session.account),
  };
}
