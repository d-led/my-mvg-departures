/**
 * API base URLs used by the adapters.
 *
 * The CORS proxy is the Cloudflare Worker in `workers/cors-proxy`; a user who
 * deploys their own changes this one URL (the proxy's paths are fixed).
 */
export const CORS_PROXY_BASE_URL =
  "https://my-mvg-departures-cors-proxy.d-led.workers.dev";

export const MVG_API_BASE = "https://www.mvg.de/api/bgw-pt/v3";
export const VBB_API_BASE = "https://v6.bvg.transport.rest";

/** Base URL of the configured CORS proxy, or the shared deployment. */
export function corsProxyBaseUrl(proxyUrl?: string): string {
  const configured = proxyUrl?.trim();
  return (
    configured && configured !== "" ? configured : CORS_PROXY_BASE_URL
  ).replace(/\/+$/, "");
}

/** The official BVG search API, reached through the CORS proxy. */
export function bvgSearchBase(proxyUrl?: string): string {
  return `${corsProxyBaseUrl(proxyUrl)}/bvg/api/search/v1`;
}

/** VRR's HAFAS EFA, reached through the CORS proxy. */
export function vrrApiBase(proxyUrl?: string): string {
  return `${corsProxyBaseUrl(proxyUrl)}/vrr`;
}
