// Session token helpers: the main app sends the token as a Bearer header,
// the retro ES5 site keeps it in an HttpOnly cookie so signed-in pages and
// XHR calls work on old browsers without localStorage or custom headers.
//
// Do not add SameSite here: several old browsers (including the 3DS browser)
// reject cookies with a SameSite attribute, and modern browsers already treat
// a cookie without SameSite as Lax. Keep Expires next to Max-Age too, because
// old browsers ignore Max-Age.

export const SESSION_COOKIE = "dr_session";
export const SESSION_TTL_SECONDS = 30 * 24 * 60 * 60;

function readCookie(request, name) {
  const header = request.headers.get("cookie") || "";
  const match = header.match(new RegExp(`(?:^|;\\s*)${name}=([^;]+)`));
  if (!match) return null;
  try {
    return decodeURIComponent(match[1]);
  } catch {
    return match[1];
  }
}

export function bearerToken(request) {
  const auth = request.headers.get("authorization") || "";
  return auth.startsWith("Bearer ") ? auth.slice(7) : null;
}

export function cookieToken(request) {
  return readCookie(request, SESSION_COOKIE);
}

export function tokenFromRequest(request) {
  return bearerToken(request) || cookieToken(request);
}

function isSecureRequest(request) {
  try {
    const url = new URL(request.url);
    if (url.protocol === "https:") return true;
    if ((request.headers.get("x-forwarded-proto") || "").split(",")[0].trim() === "https") return true;
    if ((process.env.PUBLIC_URL || "").startsWith("https://")) return true;
  } catch {
    // ignore
  }
  return false;
}

export function buildSessionCookie(token, request) {
  const secure = isSecureRequest(request) ? "; Secure" : "";
  const expires = new Date(Date.now() + SESSION_TTL_SECONDS * 1000).toUTCString();
  return `${SESSION_COOKIE}=${encodeURIComponent(token)}; Path=/; Max-Age=${SESSION_TTL_SECONDS}; Expires=${expires}; HttpOnly${secure}`;
}

export function clearSessionCookie(request) {
  const secure = isSecureRequest(request) ? "; Secure" : "";
  return `${SESSION_COOKIE}=; Path=/; Max-Age=0; Expires=Thu, 01 Jan 1970 00:00:00 GMT; HttpOnly${secure}`;
}
