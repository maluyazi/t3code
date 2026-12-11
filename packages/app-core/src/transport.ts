import { createConnectTransport } from "@connectrpc/connect-web";

export function createAuthorizedTransport(
  baseUrl: string,
  getToken: () => string | undefined,
) {
  return createConnectTransport({
    baseUrl,
    useBinaryFormat: false,
    interceptors: [
      (next) => (request) => {
        const token = getToken();
        if (token) {
          request.header.set("authorization", `Bearer ${token}`);
        }
        return next(request);
      },
    ],
  });
}
