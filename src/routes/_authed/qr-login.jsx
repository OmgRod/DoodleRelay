import { useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { CheckCircle2, Loader2, QrCode, ShieldAlert } from "lucide-react";
import { approveQrLoginRequest } from "@/lib/server-fns";
import { useAuth } from "@/lib/AuthContext";

export const Route = createFileRoute("/_authed/qr-login")({
  ssr: false,
  validateSearch: (search) => ({
    token: typeof search.token === "string" ? search.token : "",
  }),
  head: () => ({ meta: [{ title: "Approve QR sign-in - Doodle Relay" }] }),
  component: QrLoginPage,
});

function QrLoginPage() {
  const { token } = Route.useSearch();
  const { user } = useAuth();
  const approve = useServerFn(approveQrLoginRequest);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState("");

  const valid = /^[a-f0-9]{48}$/.test(token || "");

  async function onApprove() {
    if (busy || !valid) return;
    setBusy(true);
    setError("");
    try {
      await approve({ data: { token } });
      setDone(true);
    } catch (err) {
      setError(err?.message || "This sign-in request expired. Refresh the QR code and try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid min-h-screen place-items-center bg-background px-4">
      <div className="w-full max-w-md rounded-3xl border border-ink/10 bg-white p-8 text-center">
        <span className="mx-auto grid h-11 w-11 place-items-center rounded-full bg-berry/10">
          {done ? (
            <CheckCircle2 className="h-5 w-5 text-mint" />
          ) : valid ? (
            <QrCode className="h-5 w-5 text-berry" />
          ) : (
            <ShieldAlert className="h-5 w-5 text-berry" />
          )}
        </span>
        <h1 className="mt-4 font-display text-xl font-semibold text-ink">
          {done ? "Signed in on your other device" : "Approve QR sign-in"}
        </h1>

        {done ? (
          <p className="mt-2 text-sm leading-relaxed text-ink/60">
            Your retro device is now signed in as {user?.email || "your account"}. You can close this page.
          </p>
        ) : !valid ? (
          <p className="mt-2 text-sm leading-relaxed text-ink/60">
            This QR link is missing or invalid. Refresh the QR code on your retro device and scan it again.
          </p>
        ) : (
          <>
            <p className="mt-2 text-sm leading-relaxed text-ink/60">
              Only approve this if you just opened the login page on your own retro device. The device will sign in
              as <span className="font-semibold text-ink">{user?.email || "your account"}</span>.
            </p>
            {error ? <p className="mt-4 rounded-2xl bg-berry/10 px-4 py-3 text-sm text-berry">{error}</p> : null}
            <button
              type="button"
              onClick={onApprove}
              disabled={busy}
              className="mt-5 inline-flex w-full items-center justify-center gap-2 rounded-full bg-ink px-4 py-2.5 text-sm font-semibold text-paper transition hover:bg-ink/90 disabled:opacity-60"
            >
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <QrCode className="h-4 w-4" />}
              {busy ? "Approving..." : "Approve sign-in"}
            </button>
          </>
        )}

        <Link to="/" className="mt-5 inline-block text-xs font-semibold text-ink/55 hover:text-ink">
          Back to Doodle Relay
        </Link>
      </div>
    </div>
  );
}
