const isBrowser = typeof window !== "undefined";

const isClearAccessTokenRequested = () =>
  isBrowser && new URLSearchParams(window.location.search).get("clear_access_token") === "true";

const clearStoredAccessToken = () => {
  window.localStorage.removeItem("doodlerelay_session_token");
  window.localStorage.removeItem("token");
};

export function getAppParams() {
  if (isClearAccessTokenRequested()) clearStoredAccessToken();
  return {
    appId: "doodlerelay-local",
    token: isBrowser ? getAccessToken() : null,
    functionsVersion: "local",
    appBaseUrl: typeof window !== "undefined" ? window.location.origin : "",
  };
}

export function getAccessToken() {
  if (!isBrowser) return null;
  for (const key of ["doodlerelay_session_token", "token"]) {
    try {
      const v = window.localStorage.getItem(key);
      if (v) return v;
    } catch { /* ignore */ }
  }
  return null;
}
