import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { normalizeAnalyticsUrl, readAnalyticsConsent, writeAnalyticsConsent } from "@/lib/analytics";

function loadUmami(websiteId) {
  if (!websiteId || typeof document === "undefined") return;
  if (window.__doodleUmamiLoaded) return;
  window.__doodleUmamiLoaded = true;
  window.umamiBeforeSend = (type, payload) => {
    if (payload && typeof payload.url === "string") {
      payload.url = normalizeAnalyticsUrl(payload.url, window.location.origin);
    }
    if (payload && typeof payload.referrer === "string" && payload.referrer) {
      try {
        const ref = new URL(payload.referrer, window.location.origin);
        if (ref.origin === window.location.origin) {
          payload.referrer = normalizeAnalyticsUrl(payload.referrer, window.location.origin);
        }
      } catch { /* keep the referrer as it is */ }
    }
    return payload;
  };
  const script = document.createElement("script");
  script.src = "/admin/stats/script.js";
  script.defer = true;
  script.setAttribute("data-website-id", websiteId);
  script.setAttribute("data-before-send", "umamiBeforeSend");
  script.setAttribute("data-exclude-search", "true");
  script.setAttribute("data-doodle-analytics", "true");
  document.head.appendChild(script);
}

export default function AnalyticsConsent() {
  const websiteId = import.meta.env.VITE_UMAMI_WEBSITE_ID;
  const [consent, setConsent] = useState(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    setConsent(readAnalyticsConsent());
    setReady(true);
  }, []);

  useEffect(() => {
    if (consent === "granted") loadUmami(websiteId);
  }, [consent, websiteId]);

  if (!websiteId || !ready || consent === "granted" || consent === "denied") return null;

  const choose = (value) => {
    writeAnalyticsConsent(value);
    setConsent(value);
  };

  return (
    <div className="fixed inset-x-0 bottom-0 z-50 border-t border-ink/10 bg-white/95 px-4 py-3 shadow-lg backdrop-blur">
      <div className="mx-auto flex max-w-4xl flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-xs leading-relaxed text-ink/70">
          We use privacy-friendly Umami analytics to count visits and monthly active players. No ads, no cross-site
          tracking, and player and doodle IDs are hidden from page paths.{" "}
          <Link to="/privacy" className="font-semibold text-ink underline underline-offset-2">
            Privacy Policy
          </Link>
        </p>
        <div className="flex shrink-0 gap-2">
          <button
            type="button"
            onClick={() => choose("denied")}
            className="rounded-full border border-ink/15 bg-white px-3 py-1.5 text-xs font-semibold text-ink/70 hover:border-ink/35 hover:text-ink"
          >
            Decline
          </button>
          <button
            type="button"
            onClick={() => choose("granted")}
            className="rounded-full bg-ink px-3 py-1.5 text-xs font-semibold text-paper hover:bg-ink/90"
          >
            Allow analytics
          </button>
        </div>
      </div>
    </div>
  );
}
