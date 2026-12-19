/**
 * CORS-adding edge proxy for APIs that do not send Access-Control-Allow-Origin.
 *
 * Runs on Cloudflare Workers (free tier: 100,000 requests/day; V8 isolates, so
 * no container cold start). Only the fixed targets below are reachable - this
 * is not an open proxy. See README.md for deployment.
 */

const CONFIG = {
  // Origin allowed to call the proxy from a browser. "*" is for testing;
  // ALLOWED_ORIGIN in wrangler.toml (or the dashboard) wins.
  allowedOrigin: "*",
  // Longest prefix wins. stripPrefix removes the prefix before forwarding.
  routes: {
    // www.bvg.de/api/* has no CORS headers. /bvg/api/search/... -> www.bvg.de/api/search/...
    "/bvg": { target: "https://www.bvg.de", stripPrefix: true },
  },
};

function corsHeaders(request, allowedOrigin) {
  const origin = request.headers.get("Origin");
  const allowOrigin =
    allowedOrigin === "*"
      ? "*"
      : origin === allowedOrigin
        ? origin
        : undefined;

  const headers = {
    "Access-Control-Allow-Methods": "GET, POST, PUT, PATCH, DELETE, OPTIONS",
    "Access-Control-Allow-Headers":
      request.headers.get("Access-Control-Request-Headers") ??
      "Content-Type, Authorization, X-Requested-With",
    "Access-Control-Max-Age": "86400",
  };
  if (allowOrigin) {
    headers["Access-Control-Allow-Origin"] = allowOrigin;
  }
  return headers;
}

function matchRoute(pathname) {
  const prefix = Object.keys(CONFIG.routes)
    .sort((a, b) => b.length - a.length)
    .find(
      (candidate) =>
        pathname === candidate || pathname.startsWith(`${candidate}/`),
    );
  return prefix ? { prefix, route: CONFIG.routes[prefix] } : undefined;
}

export default {
  async fetch(request, env) {
    const allowedOrigin = env?.ALLOWED_ORIGIN ?? CONFIG.allowedOrigin;
    const cors = corsHeaders(request, allowedOrigin);

    // Answer preflights at the edge; they never need the upstream API.
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: cors });
    }

    const url = new URL(request.url);
    const matched = matchRoute(url.pathname);
    if (!matched) {
      return Response.json(
        { error: "Route not configured" },
        { status: 404, headers: cors },
      );
    }

    const { prefix, route } = matched;
    const forwardedPath = route.stripPrefix
      ? url.pathname.slice(prefix.length) || "/"
      : url.pathname;
    const targetUrl = new URL(forwardedPath + url.search, route.target);

    const upstreamHeaders = new Headers(request.headers);
    // The upstream must not see the browser's Origin, and the URL sets Host.
    upstreamHeaders.delete("Origin");
    upstreamHeaders.delete("Host");
    for (const [key, value] of Object.entries(route.requestHeaders ?? {})) {
      upstreamHeaders.set(key, value);
    }
    if (env?.BACKEND_API_KEY) {
      upstreamHeaders.set("X-API-Key", env.BACKEND_API_KEY);
    }

    try {
      const upstreamResponse = await fetch(
        new Request(targetUrl.toString(), {
          method: request.method,
          headers: upstreamHeaders,
          body:
            request.method !== "GET" && request.method !== "HEAD"
              ? request.body
              : null,
          redirect: "follow",
        }),
      );

      const responseHeaders = new Headers(upstreamResponse.headers);
      for (const [key, value] of Object.entries(cors)) {
        responseHeaders.set(key, value);
      }
      for (const [key, value] of Object.entries(route.responseHeaders ?? {})) {
        responseHeaders.set(key, value);
      }

      return new Response(upstreamResponse.body, {
        status: upstreamResponse.status,
        statusText: upstreamResponse.statusText,
        headers: responseHeaders,
      });
    } catch (error) {
      return Response.json(
        {
          error: "Bad Gateway",
          details: error instanceof Error ? error.message : String(error),
        },
        { status: 502, headers: cors },
      );
    }
  },
};
