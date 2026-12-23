import { Auth } from "@auth/core";
import { getToken } from "@auth/core/jwt";
import Google from "@auth/core/providers/google";
import GitHub from "@auth/core/providers/github";
import Discord from "@auth/core/providers/discord";
import { JWT_SECRET } from "@/lib/mfa.server";

// OAuth (Google, GitHub, Discord) runs on Auth.js core (@auth/core), the framework-free engine
// that NextAuth v5 is built from. Login session, 2FA and account linking stay in the app:
// Auth.js does the provider round-trip, our oauth-complete endpoint finishes the sign-in.

export const AUTHJS_BASE_PATH = "/api/auth";
export const AUTHJS_SECRET = process.env.AUTH_SECRET || process.env.NEXTAUTH_SECRET || JWT_SECRET;

const PROVIDER_FACTORIES = { google: Google, github: GitHub, discord: Discord };

function providerConfigured(id) {
  const key = id.toUpperCase();
  return Boolean(
    (process.env[`${key}_CLIENT_ID`] || "").trim() && (process.env[`${key}_CLIENT_SECRET`] || "").trim(),
  );
}

export function oauthProviderIds() {
  return Object.keys(PROVIDER_FACTORIES).filter(providerConfigured);
}

export function authJsConfig() {
  return {
    secret: AUTHJS_SECRET,
    trustHost: true,
    basePath: AUTHJS_BASE_PATH,
    session: { strategy: "jwt", maxAge: 10 * 60 },
    pages: { signIn: "/login", error: "/login" },
    providers: oauthProviderIds().map((id) => {
      const key = id.toUpperCase();
      return PROVIDER_FACTORIES[id]({
        clientId: process.env[`${key}_CLIENT_ID`].trim(),
        clientSecret: process.env[`${key}_CLIENT_SECRET`].trim(),
        // Discord adds an `iss` callback parameter; it must match the provider issuer.
        ...(id === "discord" ? { issuer: "https://discord.com" } : {}),
      });
    }),
    callbacks: {
      async signIn({ account }) {
        return !!account && oauthProviderIds().includes(account.provider);
      },
      async jwt({ token, account, user }) {
        if (account) {
          token.oauthProvider = account.provider;
          token.oauthProviderAccountId = account.providerAccountId;
          token.oauthAccessToken = account.access_token || "";
        }
        if (user) {
          token.oauthEmail = user.email || "";
          token.oauthName = user.name || "";
          token.oauthImage = user.image || "";
        }
        return token;
      },
      async redirect({ url, baseUrl }) {
        if (url.startsWith("/")) return `${baseUrl}${url}`;
        try {
          if (new URL(url).origin === new URL(baseUrl).origin) return url;
        } catch { /* fall through */ }
        return baseUrl;
      },
    },
  };
}

export function getPublicOrigin(request) {
  if (process.env.PUBLIC_URL) return process.env.PUBLIC_URL.replace(/\/+$/, "");
  const url = new URL(request.url);
  const forwardedProto = request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim();
  const forwardedHost = request.headers.get("x-forwarded-host")?.split(",")[0]?.trim();
  const proto = forwardedProto || url.protocol.replace(":", "");
  const host = forwardedHost || url.host;
  return `${proto}://${host}`;
}

function setCookiesOf(response) {
  if (typeof response.headers.getSetCookie === "function") return response.headers.getSetCookie();
  const raw = response.headers.get("set-cookie");
  return raw ? [raw] : [];
}

function cookiePair(setCookie) {
  return setCookie.split(";")[0];
}

export function secureCookieHeader(publicOrigin) {
  return publicOrigin.startsWith("https://");
}

// Starts the Auth.js sign-in flow from our own start route and returns the redirect target
// plus the cookies Auth.js wants the browser to keep (state, PKCE, callback URL).
export async function startOAuthSignIn(provider, publicOrigin, callbackUrl) {
  if (!oauthProviderIds().includes(provider)) return null;
  const config = authJsConfig();

  const csrfRes = await Auth(new Request(`${publicOrigin}${AUTHJS_BASE_PATH}/csrf`, { method: "GET" }), config);
  const csrfCookies = setCookiesOf(csrfRes);
  const csrfData = await csrfRes.json().catch(() => ({}));
  if (!csrfData.csrfToken) throw new Error("Could not create a CSRF token");

  const cookieHeader = csrfCookies.map(cookiePair).join("; ");
  const signInRes = await Auth(
    new Request(`${publicOrigin}${AUTHJS_BASE_PATH}/signin/${provider}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        cookie: cookieHeader,
      },
      body: new URLSearchParams({ csrfToken: csrfData.csrfToken, callbackUrl }).toString(),
    }),
    config,
  );

  const location = signInRes.headers.get("location");
  if (!location) {
    const detail = await signInRes.text().catch(() => "");
    throw new Error(`OAuth start failed (${signInRes.status}${detail ? `: ${detail.slice(0, 120)}` : ""})`);
  }
  // Only the sign-in cookies are needed. The CSRF response also sets a default
  // callback-url cookie that would overwrite the real completion URL.
  return { location, cookies: setCookiesOf(signInRes) };
}

// Reads the short-lived Auth.js session token that the OAuth callback wrote.
export async function readOAuthToken(request, publicOrigin) {
  const secure = secureCookieHeader(publicOrigin);
  const token = await getToken({
    req: request,
    secret: AUTHJS_SECRET,
    secureCookie: secure,
  });
  if (token) return token;
  // Fall back to the other cookie name: a proxy can terminate TLS before the app sees the request.
  return getToken({
    req: request,
    secret: AUTHJS_SECRET,
    secureCookie: !secure,
  });
}

// Removes the Auth.js cookies once our own session (or 2FA challenge) is created.
export function clearAuthJsCookies(publicOrigin) {
  const secure = secureCookieHeader(publicOrigin);
  const names = secure ? ["__Secure-authjs.session-token", "authjs.session-token"] : ["authjs.session-token"];
  return names.map(
    (name) => `${name}=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax${secure ? "; Secure" : ""}`,
  );
}
