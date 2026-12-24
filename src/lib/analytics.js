// Shared analytics helpers. Umami gets a generalized path so a profile or
// doodle slug does not turn one page into thousands of rows in the dashboard.

export const ANALYTICS_CONSENT_COOKIE = "dr_analytics_consent";

const PATH_RULES = [
  [/^\/retro\/doodle\/[^/]+/, "/retro/doodle/:id"],
  [/^\/retro\/u\/[^/]+/, "/retro/u/:id"],
  [/^\/retro\/room\/[^/]+/, "/retro/room/:code"],
  [/^\/doodle\/[^/]+/, "/doodle/:id"],
  [/^\/u\/[^/]+/, "/u/:id"],
  [/^\/room\/[^/]+/, "/room/:code"],
];

export function normalizeAnalyticsPath(rawPath) {
  let path = String(rawPath || "/").split("?")[0].split("#")[0];
  if (!path) path = "/";
  if (path.charAt(0) !== "/") path = `/${path}`;
  if (path.length > 1) path = path.replace(/\/+$/, "");
  if (!path) path = "/";
  for (const [pattern, replacement] of PATH_RULES) {
    if (pattern.test(path)) return replacement;
  }
  return path;
}

export function normalizeAnalyticsUrl(rawUrl, origin) {
  try {
    const url = new URL(rawUrl, origin || (typeof window !== "undefined" ? window.location.origin : "http://localhost"));
    const sameOrigin = !origin || url.origin === origin;
    if (sameOrigin) url.pathname = normalizeAnalyticsPath(url.pathname);
    url.search = "";
    url.hash = "";
    return url.toString();
  } catch {
    return rawUrl;
  }
}

export function readAnalyticsConsent() {
  if (typeof document === "undefined") return null;
  const header = document.cookie || "";
  const parts = header.split(";");
  for (const part of parts) {
    const trimmed = part.trim();
    const eq = trimmed.indexOf("=");
    if (eq < 0) continue;
    if (trimmed.slice(0, eq) !== ANALYTICS_CONSENT_COOKIE) continue;
    const value = trimmed.slice(eq + 1);
    return value === "granted" || value === "denied" ? value : null;
  }
  return null;
}

export function writeAnalyticsConsent(value) {
  if (typeof document === "undefined") return;
  const age = 60 * 60 * 24 * 365;
  const expires = new Date(Date.now() + age * 1000).toUTCString();
  document.cookie = `${ANALYTICS_CONSENT_COOKIE}=${value}; Path=/; Max-Age=${age}; Expires=${expires}`;
}
