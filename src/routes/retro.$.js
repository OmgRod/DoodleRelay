import { createFileRoute } from "@tanstack/react-router";
import { renderRetroPage } from "@/lib/retro/page";

export const Route = createFileRoute("/retro/$")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const url = new URL(request.url);
        const html = renderRetroPage({
          origin: url.origin,
          path: url.pathname,
          search: url.search,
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
