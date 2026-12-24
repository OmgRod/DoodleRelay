import { useEffect } from "react";
import { HeadContent, Outlet, Scripts, createRootRoute, useRouterState } from "@tanstack/react-router";
import Footer from "@/components/Footer";
import { DefaultCatchBoundary } from "@/components/DefaultCatchBoundary";
import { NotFound } from "@/components/NotFound";
import { Toaster } from "@/components/ui/sonner";
import { AuthProvider, useAuth } from "@/lib/AuthContext";
import { applyTheme } from "@/lib/progression";
import LegalUpdateModal from "@/components/legal/LegalUpdateModal";
import appCss from "@/index.scss?url";

export const Route = createRootRoute({
  // Per-page <title>/meta come from each route's head(); this is the shared base.
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { name: "theme-color", content: "#FF488A" },
      { name: "mobile-web-app-capable", content: "yes" },
      { name: "apple-mobile-web-app-capable", content: "yes" },
      { name: "apple-mobile-web-app-status-bar-style", content: "default" },
      { name: "apple-mobile-web-app-title", content: "Doodle Relay" },
      { title: "Doodle Relay" },
      { name: "description", content: "A multiplayer drawing telephone party game." },
    ],
    scripts: import.meta.env.VITE_UMAMI_WEBSITE_ID
      ? [
          {
            defer: true,
            src: "/admin/stats/script.js",
            "data-website-id": import.meta.env.VITE_UMAMI_WEBSITE_ID,
          },
        ]
      : [],
    links: [
      { rel: "manifest", href: "/manifest.webmanifest" },
      { rel: "apple-touch-icon", href: "/apple-touch-icon.png" },
      { rel: "icon", href: "/favicon.png" },
      { rel: "stylesheet", href: appCss },
      { rel: "preconnect", href: "https://fonts.googleapis.com" },
      { rel: "preconnect", href: "https://fonts.gstatic.com", crossOrigin: "anonymous" },
      {
        rel: "stylesheet",
        href: "https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:opsz,wght@12..96,400..800&family=Inter:wght@400..700&display=swap",
      },
    ],
  }),
  errorComponent: DefaultCatchBoundary,
  notFoundComponent: () => <NotFound />,
  shellComponent: RootDocument,
  component: RootComponent,
});

function Presence() {
  const { user } = useAuth();

  // Keep the visitor's `lastSeen` fresh on the server while they use the app on
  // any page, so the online/offline indicator on profiles stays accurate.
  useEffect(() => {
    if (!user) return;
    const tick = () => {
      fetch("/api/base44/auth/me", { credentials: "include" }).catch(() => { /* ignore */ });
    };
    tick();
    const id = setInterval(tick, 30_000);
    return () => clearInterval(id);
  }, [user]);

  return null;
}

function RootComponent() {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  // The live game room has its own full-screen layout: no footer there.
  const showFooter = !pathname.startsWith("/room/");
  return (
    <AuthProvider>
      <Presence />
      <Outlet />
      {showFooter && <Footer />}
      <LegalUpdateModal />
      <Toaster />
    </AuthProvider>
  );
}

// The document. There is no index.html: the server renders <html> from here.
function RootDocument({ children }) {
  useEffect(() => {
    try {
      const saved = window.localStorage.getItem("doodlerelay_theme") || "light";
      applyTheme(saved);
    } catch { /* ignore */ }
    if (import.meta.env.PROD && "serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => { /* ignore */ });
    }
  }, []);
  return (
    <html lang="en">
      <head>
        <HeadContent />
      </head>
      {/* data-react-root: the builder's preview bridge looks for #root and falls back to this. */}
      <body data-react-root="true">
        {children}
        <Scripts />
      </body>
    </html>
  );
}
