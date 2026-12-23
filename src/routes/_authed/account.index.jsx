import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/_authed/account/")({
  ssr: false,
  beforeLoad: () => {
    throw redirect({ to: "/account/settings", replace: true });
  },
});
