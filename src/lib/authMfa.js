import { base44 } from "@/api/base44Client";
import { getAppParams } from "@/lib/app-params";

const appId = () => getAppParams().appId;

async function post(suffix, body, token) {
  const response = await fetch(`/api/base44/auth/${suffix}`, {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify(body),
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result.error?.message || result.detail || result.error || "Unable to sign in");
  return result;
}

// Password sign-in against the local auth API. Returns an access_token, or an MFA challenge.
export async function loginWithMfa(email, password) {
  const result = await post("login", { email, password });
  if (result.access_token) base44.auth.setToken(result.access_token);
  return result;
}

export async function continueMfa(result, returnTo) {
  const encode = (bytes) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  const verifier = encode(crypto.getRandomValues(new Uint8Array(32)));
  const challenge = encode(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier))));
  const { code } = await post("mfa/handoff", { code_challenge: challenge }, result.mfa_session_token);
  sessionStorage.setItem(`app-mfa-pkce:${appId()}`, verifier);
  const url = new URL("/auth/mfa", window.location.origin);
  url.search = new URLSearchParams({ app_id: appId(), mfa_code: code, from_url: returnTo });
  window.location.assign(url.href);
}

// provider: "google" | "github" | "discord"
export async function loginWithSocial(provider, returnTo) {
  const url = new URL("/api/base44/auth/oauth-" + encodeURIComponent(provider), window.location.origin);
  url.searchParams.set("returnTo", returnTo || "/");
  window.location.assign(url.href);
}

export function loginWithGoogle(returnTo) {
  return loginWithSocial("google", returnTo);
}
