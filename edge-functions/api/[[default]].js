const ALLOWED_PATH_PREFIXES = [
  "/base.auth.v1.AuthService/",
  "/lefit.booking.v1.BookingService/",
  "/lefit.payment.v1.PaymentService/",
  "/lefit.access.v1.AccessService/",
];

const UPSTREAM_TIMEOUT_MS = 25_000;

function isAllowedPath(pathname) {
  if (pathname === "/health") return true;
  return ALLOWED_PATH_PREFIXES.some((prefix) => pathname.startsWith(prefix));
}

export async function onRequest(context) {
  const { request, env } = context;
  const backendBase = (env?.BACKEND_URL || "").trim().replace(/\/+$/, "");

  if (!backendBase) {
    return new Response(
      JSON.stringify({
        error: "BACKEND_URL environment variable is not configured in EdgeOne Pages.",
      }),
      {
        status: 500,
        headers: { "content-type": "application/json; charset=utf-8" },
      },
    );
  }

  const incomingUrl = new URL(request.url);
  const upstreamPath = incomingUrl.pathname.replace(/^\/api(?=\/|$)/, "") || "/";

  if (!isAllowedPath(upstreamPath)) {
    return new Response(JSON.stringify({ error: "Not found" }), {
      status: 404,
      headers: { "content-type": "application/json; charset=utf-8" },
    });
  }

  const targetUrl = `${backendBase}${upstreamPath}${incomingUrl.search}`;

  const upstreamHeaders = new Headers(request.headers);
  upstreamHeaders.delete("host");
  upstreamHeaders.delete("origin");
  upstreamHeaders.delete("referer");

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), UPSTREAM_TIMEOUT_MS);

  const init = {
    method: request.method,
    headers: upstreamHeaders,
    redirect: "manual",
    signal: controller.signal,
  };

  if (request.method !== "GET" && request.method !== "HEAD") {
    init.body = request.body;
  }

  try {
    const upstreamResponse = await fetch(targetUrl, init);
    const responseHeaders = new Headers(upstreamResponse.headers);
    responseHeaders.delete("transfer-encoding");
    responseHeaders.delete("connection");

    return new Response(upstreamResponse.body, {
      status: upstreamResponse.status,
      statusText: upstreamResponse.statusText,
      headers: responseHeaders,
    });
  } catch (err) {
    const timedOut = err instanceof Error && err.name === "AbortError";
    return new Response(
      JSON.stringify({
        error: timedOut
          ? "Upstream backend timed out"
          : "Upstream backend unreachable",
      }),
      {
        status: timedOut ? 504 : 502,
        headers: { "content-type": "application/json; charset=utf-8" },
      },
    );
  } finally {
    clearTimeout(timeoutId);
  }
}
