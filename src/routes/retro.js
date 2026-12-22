import { createFileRoute } from "@tanstack/react-router";
import { renderRetroPage } from "@/lib/retro/page";

export const Route = createFileRoute("/retro")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const origin = new URL(request.url).origin;
        const html = renderRetroPage({
          origin,
        });
        return new Response(html, {
          headers: {
            "content-type": "text/html; charset=utf-8",
            "cache-control": "no-store",
          },
        });
      },
    },
  },
});
