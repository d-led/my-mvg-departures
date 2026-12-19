/**
 * CORS-adding edge proxy for APIs that do not send Access-Control-Allow-Origin.
 *
 * One Cloudflare Worker fronts every no-CORS transport API under its own path
 * prefix. Runs on the free tier (100,000 requests/day; V8 isolates, so no
 * container cold start). Only the fixed targets below (plus any ROUTES set in
 * the environment) are reachable - this is not an open proxy. See README.md.
 */

/**
 * Only APIs that do NOT send CORS headers belong here. MVG, VBB (transport.rest)
 * and the VGN/VVO EFA instances already send `Access-Control-Allow-Origin: *`,
 * so the SPA calls them directly; proxying them would only add a hop.
 */
const DEFAULT_ROUTES = {
  // Berlin/Brandenburg official search API (no CORS upstream)
  "/bvg": { target: "https://www.bvg.de", stripPrefix: true },
  // NRW / Wuppertal (HAFAS EFA, no CORS upstream)
  "/vrr": { target: "https://efa.vrr.de/vrr", stripPrefix: true },
};

/**
 * Our GitHub Pages site and any localhost port. Browsers send only the origin
 * in the Origin header, so a configured URL with a path is reduced to its origin.
 */
const DEFAULT_ALLOWED_ORIGINS =
  "https://d-led.github.io/my-mvg-departures/,http://localhost:*,http://127.0.0.1:*,http://[::1]:*";

function escapeRegex(value) {
  return value.replace(/[.+?^${}()|[\]\\]/g, "\\$&");
}

function normalizeOriginPattern(pattern) {
  if (pattern.includes("*")) {
    return pattern;
  }
  try {
    return new URL(pattern).origin;
  } catch {
    return pattern;
  }
}

function parseOriginPatterns(env) {
  const raw =
    env?.ALLOWED_ORIGINS ?? env?.ALLOWED_ORIGIN ?? DEFAULT_ALLOWED_ORIGINS;
  return String(raw)
    .split(",")
    .map((pattern) => pattern.trim())
    .filter((pattern) => pattern.length > 0)
    .map(normalizeOriginPattern);
}

function originMatches(pattern, origin) {
  if (pattern === origin) {
    return true;
  }
  if (!pattern.includes("*")) {
    return false;
  }
  const regex = new RegExp(
    `^${pattern.split("*").map(escapeRegex).join(".*")}$`,
  );
  return regex.test(origin);
}

function corsHeaders(request, allowedOrigins) {
  const origin = request.headers.get("Origin");
  const allowAll = allowedOrigins.includes("*");
  const allowed =
    allowAll ||
    (origin !== null &&
      allowedOrigins.some((pattern) => originMatches(pattern, origin)));

  const headers = {
    "Access-Control-Allow-Methods": "GET, POST, PUT, PATCH, DELETE, OPTIONS",
    "Access-Control-Allow-Headers":
      request.headers.get("Access-Control-Request-Headers") ??
      "Content-Type, Authorization, X-Requested-With",
    "Access-Control-Max-Age": "86400",
  };

  if (allowAll) {
    headers["Access-Control-Allow-Origin"] = "*";
  } else if (allowed && origin !== null) {
    headers["Access-Control-Allow-Origin"] = origin;
    headers.Vary = "Origin";
  }
  return headers;
}

function parseRouteOverrides(raw) {
  if (typeof raw !== "string" || raw.trim() === "") {
    return {};
  }
  try {
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      return parsed;
    }
  } catch {
    // A malformed override must not take the whole proxy down.
  }
  return {};
}

function routesFor(env) {
  return { ...DEFAULT_ROUTES, ...parseRouteOverrides(env?.ROUTES) };
}

function matchRoute(routes, pathname) {
  const prefix = Object.keys(routes)
    .sort((a, b) => b.length - a.length)
    .find(
      (candidate) =>
        pathname === candidate || pathname.startsWith(`${candidate}/`),
    );
  return prefix ? { prefix, route: routes[prefix] } : undefined;
}

export default {
  async fetch(request, env) {
    const cors = corsHeaders(request, parseOriginPatterns(env));

    // Answer preflights at the edge; they never need the upstream API.
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: cors });
    }

    const routes = routesFor(env);
    const url = new URL(request.url);
    const matched = matchRoute(routes, url.pathname);
    if (!matched || typeof matched.route?.target !== "string") {
      return Response.json(
        { error: "Route not configured" },
        { status: 404, headers: cors },
      );
    }

    const { prefix, route } = matched;
    const forwardedPath = route.stripPrefix
      ? url.pathname.slice(prefix.length) || "/"
      : url.pathname;
    const targetBase = route.target.endsWith("/")
      ? route.target
      : `${route.target}/`;
    const targetUrl = new URL(
      forwardedPath.replace(/^\/+/, "") + url.search,
      targetBase,
    );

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
