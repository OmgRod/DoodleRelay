import { useState } from "react";
import { startAuthentication } from "@simplewebauthn/browser";
import { KeyRound, Loader2, Mail, Smartphone, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/lib/AuthContext";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

function authHeaders() {
  const token =
    typeof window !== "undefined"
      ? window.localStorage.getItem("doodlerelay_session_token") || window.localStorage.getItem("token")
      : null;
  return {
    "Content-Type": "application/json",
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
}

async function api(path, body) {
  const res = await fetch(`/api/base44/auth/${path}`, {
    method: body === undefined ? "GET" : "POST",
    headers: authHeaders(),
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "Something went wrong. Try again.");
  return data;
}

function methodsFor(status) {
  const list = [];
  if (status?.hasPassword) list.push({ id: "password", label: "Password", icon: KeyRound });
  if (status?.totpEnabled) list.push({ id: "totp", label: "Authenticator app", icon: Smartphone });
  if (status?.passkeys?.length) list.push({ id: "passkey", label: "Passkey", icon: KeyRound });
  if (status?.emailEnabled) list.push({ id: "email", label: "Email code", icon: Mail });
  return list;
}

export default function DeleteAccountCard() {
  const { user, logout } = useAuth();
  const [open, setOpen] = useState(false);
  const [status, setStatus] = useState(null);
  const [statusError, setStatusError] = useState("");
  const [method, setMethod] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [emailToken, setEmailToken] = useState("");
  const [sendingEmail, setSendingEmail] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const methods = methodsFor(status);

  const resetForm = () => {
    setStatus(null);
    setStatusError("");
    setMethod("");
    setPassword("");
    setCode("");
    setEmailToken("");
    setConfirmed(false);
    setError("");
  };

  const openDialog = async () => {
    resetForm();
    setOpen(true);
    try {
      const data = await api("mfa-status");
      setStatus(data);
      setMethod(methodsFor(data)[0]?.id || "");
    } catch (err) {
      setStatusError(err.message || "Could not load your verification methods.");
    }
  };

  const closeDialog = () => {
    if (busy) return;
    setOpen(false);
    resetForm();
  };

  const chooseMethod = (id) => {
    setMethod(id);
    setCode("");
    setEmailToken("");
    setError("");
  };

  const sendEmailCode = async () => {
    if (sendingEmail) return;
    setSendingEmail(true);
    setError("");
    try {
      const data = await api("delete-account/email/send", {});
      setEmailToken(data.emailToken || "");
      setCode("");
      toast.success("Code sent to your email.");
    } catch (err) {
      setError(err.message || "Could not send the email code.");
    } finally {
      setSendingEmail(false);
    }
  };

  const deleteAccount = async (event) => {
    event.preventDefault();
    if (busy) return;
    if (!confirmed) {
      setError("Tick the box to confirm that you want to delete your account.");
      return;
    }
    setError("");
    setBusy(true);
    try {
      const payload = { method };
      if (method === "password") {
        if (!password) throw new Error("Enter your password.");
        payload.password = password;
      } else if (method === "totp") {
        if (code.length !== 6) throw new Error("Enter the 6-digit code from your authenticator app.");
        payload.code = code;
      } else if (method === "email") {
        if (!emailToken) throw new Error("Send the email code first.");
        if (code.length !== 6) throw new Error("Enter the 6-digit code from your email.");
        payload.code = code;
        payload.emailToken = emailToken;
      } else if (method === "passkey") {
        const optionsData = await api("delete-account/passkey/options", {});
        const response = await startAuthentication({ optionsJSON: optionsData.options });
        payload.passkeyToken = optionsData.passkeyToken;
        payload.response = response;
      } else {
        throw new Error("Choose a verification method.");
      }

      const result = await api("delete-account", payload);
      if (!result.ok) throw new Error("Couldn't delete your account. Try again.");
      toast.success("Your account was deleted.");
      await logout();
      window.location.replace("/");
    } catch (err) {
      setBusy(false);
      const message = err?.message || "";
      setError(
        message.toLowerCase().includes("passkey") || message.toLowerCase().includes("operation")
          ? "Passkey check failed. Try again or use another method."
          : message || "Couldn't delete your account. Try again.",
      );
    }
  };

  if (!user) return null;

  return (
    <>
      <div className="rounded-2xl border border-berry/50 bg-berry/10 p-5">
        <h3 className="font-semibold text-ink">Delete your account</h3>
        <p className="mt-1 text-sm text-ink/60">
          This permanently removes your profile, doodles, and game history and signs you out. You must
          confirm with your password or a two-factor method.
        </p>
        <button
          type="button"
          onClick={openDialog}
          className="mt-3 inline-flex items-center gap-1.5 rounded-full border border-berry/50 bg-white px-4 py-2 text-xs font-semibold text-berry transition hover:bg-berry hover:text-white disabled:opacity-50"
        >
          <Trash2 className="h-3.5 w-3.5" /> Delete my account
        </button>
      </div>

      <Dialog open={open} onOpenChange={(next) => (next ? openDialog() : closeDialog())}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Delete your account</DialogTitle>
            <DialogDescription>
              This permanently deletes your account and cannot be undone. Confirm with your password or a
              two-factor method to continue.
            </DialogDescription>
          </DialogHeader>

          {statusError ? (
            <p className="rounded-xl border border-berry/40 bg-berry/10 p-3 text-sm text-berry">{statusError}</p>
          ) : !status ? (
            <div className="flex items-center gap-2 py-4 text-sm text-ink/60">
              <Loader2 className="h-4 w-4 animate-spin" /> Loading verification methods...
            </div>
          ) : methods.length === 0 ? (
            <div className="space-y-2 rounded-xl border border-berry/40 bg-berry/10 p-3 text-sm text-ink/75">
              <p className="font-semibold text-ink">No verification method is set up.</p>
              <p>
                This account has no password and no two-factor method. Add a password or enable two-factor
                authentication above before deleting your account.
              </p>
            </div>
          ) : (
            <form onSubmit={deleteAccount} className="space-y-4">
              <div className="space-y-1.5">
                <Label>Verify with</Label>
                <div className="grid grid-cols-2 gap-2">
                  {methods.map((m) => {
                    const Icon = m.icon;
                    const active = method === m.id;
                    return (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => chooseMethod(m.id)}
                        className={`inline-flex items-center justify-center gap-1.5 rounded-full border px-3 py-2 text-xs font-semibold transition ${
                          active
                            ? "border-ink bg-ink text-paper"
                            : "border-ink/15 bg-white text-ink/65 hover:text-ink"
                        }`}
                      >
                        <Icon className="h-3.5 w-3.5" /> {m.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {method === "password" && (
                <div className="space-y-1.5">
                  <Label htmlFor="delete-account-password">Password</Label>
                  <Input
                    id="delete-account-password"
                    type="password"
                    autoComplete="current-password"
                    placeholder="Enter your password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    disabled={busy}
                  />
                </div>
              )}

              {method === "totp" && (
                <div className="space-y-1.5">
                  <Label htmlFor="delete-account-totp">Code from your authenticator app</Label>
                  <Input
                    id="delete-account-totp"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    maxLength={6}
                    placeholder="123456"
                    value={code}
                    onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                    disabled={busy}
                  />
                </div>
              )}

              {method === "email" && (
                <div className="space-y-2">
                  {!emailToken ? (
                    <>
                      <p className="text-sm text-ink/65">
                        We will send a 6-digit code to {user.email}.
                      </p>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="rounded-full"
                        disabled={sendingEmail || busy}
                        onClick={sendEmailCode}
                      >
                        {sendingEmail && <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />}
                        {sendingEmail ? "Sending..." : "Send code to my email"}
                      </Button>
                    </>
                  ) : (
                    <>
                      <p className="text-sm text-ink/65">
                        Enter the 6-digit code we sent to {user.email}.
                      </p>
                      <Label htmlFor="delete-account-email-code">Code from your email</Label>
                      <Input
                        id="delete-account-email-code"
                        inputMode="numeric"
                        autoComplete="one-time-code"
                        maxLength={6}
                        placeholder="123456"
                        value={code}
                        onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                        disabled={busy}
                      />
                      <button
                        type="button"
                        disabled={sendingEmail || busy}
                        onClick={sendEmailCode}
                        className="text-xs font-semibold text-ink/60 underline hover:text-ink disabled:opacity-50"
                      >
                        {sendingEmail ? "Sending..." : "Send a new code"}
                      </button>
                    </>
                  )}
                </div>
              )}

              {method === "passkey" && (
                <p className="rounded-xl border border-ink/10 bg-background/60 p-3 text-sm text-ink/65">
                  Press “Delete my account” below, then confirm with your passkey when your browser asks.
                </p>
              )}

              <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-berry/30 bg-berry/5 p-3 text-sm text-ink">
                <input
                  type="checkbox"
                  checked={confirmed}
                  onChange={(e) => setConfirmed(e.target.checked)}
                  disabled={busy}
                  className="mt-0.5 h-4 w-4 shrink-0 accent-[var(--berry,#ff488a)]"
                />
                <span>
                  I understand that deleting my account permanently removes my profile, doodles, unlocks and
                  game history. This cannot be undone.
                </span>
              </label>

              {error && <p className="text-sm font-medium text-berry">{error}</p>}

              <DialogFooter className="gap-2 sm:gap-2">
                <Button type="button" variant="outline" className="rounded-full" disabled={busy} onClick={closeDialog}>
                  Cancel
                </Button>
                <Button
                  type="submit"
                  disabled={busy || !confirmed}
                  className="rounded-full bg-berry text-white hover:bg-berry/90"
                >
                  {busy && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />}
                  {busy ? "Verifying..." : "Delete my account"}
                </Button>
              </DialogFooter>
            </form>
          )}

          {methods.length === 0 && status && (
            <DialogFooter>
              <Button type="button" variant="outline" className="rounded-full" onClick={closeDialog}>
                Close
              </Button>
            </DialogFooter>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
