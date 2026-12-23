import { createFileRoute } from "@tanstack/react-router";
import { Auth } from "@auth/core";
import { authJsConfig, getPublicOrigin } from "@/lib/authjs.server";

// Auth.js (NextAuth core) catch-all: /api/auth/signin, /api/auth/callback/<provider>, etc.
async function handleAuthRequest(request) {
  const origin = getPublicOrigin(request);
  const url = new URL(request.url);
  const target = `${origin}${url.pathname}${url.search}`;
  const init = { method: request.method, headers: request.headers };
  if (request.method !== "GET" && request.method !== "HEAD") {
    init.body = await request.arrayBuffer();
  }
  return Auth(new Request(target, init), authJsConfig());
}

export const Route = createFileRoute("/api/auth/$")({
  server: {
    handlers: {
      GET: ({ request }) => handleAuthRequest(request),
      POST: ({ request }) => handleAuthRequest(request),
    },
  },
});
