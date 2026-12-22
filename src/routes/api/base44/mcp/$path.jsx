import { createFileRoute } from "@tanstack/react-router";
import { createClientFromRequest } from "@base44/sdk";

function json(data, status = 200) {
  return Response.json(data, { status });
}

function errorResponse(message, status = 400) {
  return json({ error: message }, status);
}

async function getUserFromRequest(request) {
  const client = createClientFromRequest(request);
  try {
    return await client.auth.me();
  } catch {
    return null;
  }
}

export const Route = createFileRoute("/api/base44/mcp/$path")({
  server: {
    handlers: {
      GET: async ({ request, params }) => {
        const path = params.path || "";
        const user = await getUserFromRequest(request);

        if (path === "consent-info") {
          const url = new URL(request.url);
          const ctx = url.searchParams.get("ctx");
          if (!ctx) return errorResponse("Missing ctx", 400);
          return json({
            authenticated: !!user,
            login_path: "/login",
            client_name: "Local AI client",
            app_name: "DoodleRelay",
            tools: [],
          });
        }
        return errorResponse("Not found", 404);
      },

      POST: async ({ request, params }) => {
        const path = params.path || "";
        const body = await request.json().catch(() => ({}));

        if (path === "respond") {
          const { ctx, action } = body;
          if (!ctx) return errorResponse("Missing ctx", 400);
          return json({ redirect_url: "/" });
        }
        return errorResponse("Not found", 404);
      },
    },
  },
});
