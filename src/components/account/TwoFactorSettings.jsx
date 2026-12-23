import { useEffect, useState } from "react";
import { KeyRound, Loader2, Mail, ShieldCheck, Smartphone, Trash2 } from "lucide-react";
import { startRegistration } from "@simplewebauthn/browser";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { CopyKeyButton, CodeField } from "@/components/auth/MfaParts";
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

// Two-factor authentication settings: authenticator app, passkeys, and email codes
// (email codes are only offered when the server has email sending configured).
export default function TwoFactorSettings() {
  const [status, setStatus] = useState(null);
  const [loadError, setLoadError] = useState("");

  const [totpSetup, setTotpSetup] = useState(null);
  const [totpCode, setTotpCode] = useState("");
  const [totpDisableOpen, setTotpDisableOpen] = useState(false);
  const [totpDisableCode, setTotpDisableCode] = useState("");
  const [totpBusy, setTotpBusy] = useState(false);

  const [emailAction, setEmailAction] = useState(null);
  const [emailToken, setEmailToken] = useState("");
  const [emailCode, setEmailCode] = useState("");
  const [emailBusy, setEmailBusy] = useState(false);

  const [passkeyOpen, setPasskeyOpen] = useState(false);
  const [passkeyBusy, setPasskeyBusy] = useState(false);
  const [passkeyError, setPasskeyError] = useState("");

  const load = async () => {
    setLoadError("");
    try {
      setStatus(await api("mfa-status"));
    } catch (err) {
      setLoadError(err.message || "Could not load two-factor settings.");
    }
  };

  useEffect(() => {
    load();
  }, []);

  const closeTotpSetup = () => {
    if (totpBusy) return;
    setTotpSetup(null);
    setTotpCode("");
  };

  const startTotp = async () => {
    setTotpBusy(true);
    try {
      const data = await api("mfa/totp/setup", {});
      setTotpSetup(data);
      setTotpCode("");
    } catch (err) {
      toast.error(err.message || "Could not start authenticator setup.");
    } finally {
      setTotpBusy(false);
    }
  };

  const enableTotp = async () => {
    if (totpCode.length !== 6) return;
    setTotpBusy(true);
    try {
      await api("mfa/totp/enable", { code: totpCode });
      setTotpSetup(null);
      setTotpCode("");
      await load();
      toast.success("Authenticator app is on");
    } catch (err) {
      toast.error(err.message || "Could not verify the code.");
    } finally {
      setTotpBusy(false);
    }
  };

  const closeTotpDisable = () => {
    if (totpBusy) return;
    setTotpDisableOpen(false);
    setTotpDisableCode("");
  };

  const disableTotp = async () => {
    if (totpDisableCode.length !== 6) return;
    setTotpBusy(true);
    try {
      await api("mfa/totp/disable", { code: totpDisableCode });
      setTotpDisableOpen(false);
      setTotpDisableCode("");
      await load();
      toast.success("Authenticator app is off");
    } catch (err) {
      toast.error(err.message || "Could not verify the code.");
    } finally {
      setTotpBusy(false);
    }
  };

  const closeEmail = () => {
    if (emailBusy) return;
    setEmailAction(null);
    setEmailToken("");
    setEmailCode("");
  };

  const startEmail = async (action) => {
    setEmailBusy(true);
    try {
      const data = await api("mfa/email/start", { action });
      setEmailAction(action);
      setEmailToken(data.token);
      setEmailCode("");
    } catch (err) {
      toast.error(err.message || "Could not send the email code.");
    } finally {
      setEmailBusy(false);
    }
  };

  const finishEmail = async () => {
    if (emailCode.length !== 6 || !emailAction) return;
    setEmailBusy(true);
    try {
      await api("mfa/email/finish", { token: emailToken, code: emailCode, action: emailAction });
      toast.success(emailAction === "enable" ? "Email codes are on" : "Email codes are off");
      setEmailAction(null);
      setEmailToken("");
      setEmailCode("");
      await load();
    } catch (err) {
      toast.error(err.message || "Could not verify the code.");
    } finally {
      setEmailBusy(false);
    }
  };

  const openPasskey = () => {
    setPasskeyError("");
    setPasskeyOpen(true);
  };

  const closePasskey = () => {
    if (passkeyBusy) return;
    setPasskeyOpen(false);
    setPasskeyError("");
  };

  const addPasskey = async () => {
    if (typeof window === "undefined" || !window.PublicKeyCredential) {
      setPasskeyError("This browser does not support passkeys.");
      return;
    }
    setPasskeyError("");
    setPasskeyBusy(true);
    try {
      const optionsData = await api("passkeys/register-options", {});
      const response = await startRegistration({ optionsJSON: optionsData.options });
      await api("passkeys/register-verify", { response, token: optionsData.token, name: "Passkey" });
      await load();
      setPasskeyOpen(false);
      toast.success("Passkey added");
    } catch (err) {
      const message = err?.name === "NotAllowedError" ? "Passkey setup was cancelled." : err.message || "Could not add the passkey.";
      setPasskeyError(message);
    } finally {
      setPasskeyBusy(false);
    }
  };

  const removePasskey = async (id) => {
    try {
      await api("passkeys/remove", { id });
      await load();
      toast.success("Passkey removed");
    } catch (err) {
      toast.error(err.message || "Could not remove the passkey.");
    }
  };

  return (
    <div className="border-t border-border pt-5">
      <div className="mb-3 flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
        <ShieldCheck className="h-3.5 w-3.5" /> Two-Factor Authentication
      </div>
      {loadError && <p className="mb-3 text-xs text-destructive">{loadError}</p>}
      {!status && !loadError && <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />}

      {status && (
        <div className="space-y-3">
          {/* Authenticator app */}
          <div className="rounded-xl border border-border bg-muted/30 p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-start gap-3">
                <Smartphone className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
                <div>
                  <div className="text-sm font-semibold">Authenticator app</div>
                  <div className={`text-xs ${status.totpEnabled ? "font-medium text-emerald-500" : "text-muted-foreground"}`}>
                    {status.totpEnabled
                      ? "Enabled - a 6-digit code is required at sign-in."
                      : "Use Google Authenticator, Aegis, 1Password or any TOTP app."}
                  </div>
                </div>
              </div>
              {!status.totpEnabled ? (
                <Button type="button" size="sm" variant="outline" className="h-7 rounded-full px-2.5 text-xs" disabled={totpBusy} onClick={startTotp}>
                  {totpBusy && <Loader2 className="mr-1 h-3 w-3 animate-spin" />} Enable
                </Button>
              ) : (
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  className="h-7 rounded-full px-2.5 text-xs"
                  onClick={() => { setTotpDisableCode(""); setTotpDisableOpen(true); }}
                >
                  Disable
                </Button>
              )}
            </div>
          </div>

          {/* Passkeys */}
          <div className="rounded-xl border border-border bg-muted/30 p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-start gap-3">
                <KeyRound className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
                <div>
                  <div className="text-sm font-semibold">Passkeys</div>
                  <div className={`text-xs ${status.passkeys.length ? "font-medium text-emerald-500" : "text-muted-foreground"}`}>
                    {status.passkeys.length
                      ? `${status.passkeys.length} passkey${status.passkeys.length === 1 ? "" : "s"} set up`
                      : "Use your phone, fingerprint, face or security key to sign in."}
                  </div>
                </div>
              </div>
              <Button type="button" size="sm" variant="outline" className="h-7 rounded-full px-2.5 text-xs" disabled={passkeyBusy} onClick={openPasskey}>
                {passkeyBusy && <Loader2 className="mr-1 h-3 w-3 animate-spin" />} Add passkey
              </Button>
            </div>
            {status.passkeys.length > 0 && (
              <ul className="mt-3 space-y-2">
                {status.passkeys.map((pk) => (
                  <li key={pk.id} className="flex items-center justify-between gap-2 rounded-lg border border-border bg-background px-3 py-2 text-xs">
                    <span className="font-medium">{pk.name || "Passkey"}</span>
                    <button
                      type="button"
                      onClick={() => removePasskey(pk.id)}
                      className="inline-flex items-center gap-1 text-destructive hover:underline"
                    >
                      <Trash2 className="h-3 w-3" /> Remove
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {/* Email codes (only when the server has email sending configured) */}
          {status.emailConfigured && (
            <div className="rounded-xl border border-border bg-muted/30 p-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-start gap-3">
                  <Mail className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
                  <div>
                    <div className="text-sm font-semibold">Email codes</div>
                    <div className={`text-xs ${status.emailEnabled ? "font-medium text-emerald-500" : "text-muted-foreground"}`}>
                      {status.emailEnabled
                        ? "Enabled - a 6-digit code is emailed to you at sign-in."
                        : "Get a 6-digit code at your account email address."}
                    </div>
                  </div>
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant={status.emailEnabled ? "ghost" : "outline"}
                  className="h-7 rounded-full px-2.5 text-xs"
                  disabled={emailBusy}
                  onClick={() => startEmail(status.emailEnabled ? "disable" : "enable")}
                >
                  {emailBusy && !emailAction && <Loader2 className="mr-1 h-3 w-3 animate-spin" />}
                  {status.emailEnabled ? "Disable" : "Enable"}
                </Button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Authenticator setup dialog */}
      <Dialog open={!!totpSetup} onOpenChange={(open) => { if (!open) closeTotpSetup(); }}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Set up authenticator app</DialogTitle>
            <DialogDescription>
              Scan the QR code with your authenticator app, or enter the setup key by hand. Then enter the 6-digit code it shows.
            </DialogDescription>
          </DialogHeader>
          {totpSetup && (
            <div className="space-y-4">
              <div className="flex flex-col items-center gap-2 text-xs">
                {totpSetup.qr_code && (
                  <img src={totpSetup.qr_code} alt="Authenticator QR code" className="h-44 w-44 rounded-lg border border-border bg-white p-1" />
                )}
                <p className="text-muted-foreground">Can't scan it? Enter this key:</p>
                <div className="flex items-center gap-1 rounded-lg border border-border bg-background px-3 py-1.5">
                  <code className="break-all text-center font-mono tracking-wider">{totpSetup.secret_formatted}</code>
                  <CopyKeyButton text={totpSetup.secret_formatted} />
                </div>
              </div>
              <CodeField
                id="totp-setup-code"
                label="Code from the app"
                value={totpCode}
                onChange={setTotpCode}
                onComplete={enableTotp}
              />
            </div>
          )}
          <DialogFooter className="gap-2 sm:gap-0">
            <Button type="button" variant="outline" className="rounded-full" disabled={totpBusy} onClick={closeTotpSetup}>
              Cancel
            </Button>
            <Button type="button" className="rounded-full" disabled={totpBusy || totpCode.length !== 6} onClick={enableTotp}>
              {totpBusy && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />} Verify &amp; turn on
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Authenticator disable dialog */}
      <Dialog open={totpDisableOpen} onOpenChange={(open) => { if (!open) closeTotpDisable(); }}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Turn off authenticator app?</DialogTitle>
            <DialogDescription>
              Enter a current 6-digit code from your authenticator app to turn it off.
            </DialogDescription>
          </DialogHeader>
          <CodeField
            id="totp-disable-code"
            label="Code from the app"
            value={totpDisableCode}
            onChange={setTotpDisableCode}
            onComplete={disableTotp}
          />
          <DialogFooter className="gap-2 sm:gap-0">
            <Button type="button" variant="outline" className="rounded-full" disabled={totpBusy} onClick={closeTotpDisable}>
              Cancel
            </Button>
            <Button type="button" variant="destructive" className="rounded-full" disabled={totpBusy || totpDisableCode.length !== 6} onClick={disableTotp}>
              {totpBusy && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />} Turn off
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Email codes dialog */}
      <Dialog open={!!emailAction} onOpenChange={(open) => { if (!open) closeEmail(); }}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>{emailAction === "disable" ? "Turn off email codes?" : "Turn on email codes"}</DialogTitle>
            <DialogDescription>
              Enter the 6-digit code we sent to your account email address
              {emailAction === "disable" ? " to turn email codes off." : " to turn email codes on."}
            </DialogDescription>
          </DialogHeader>
          <CodeField
            id="email-mfa-code"
            label="Code from your email"
            value={emailCode}
            onChange={setEmailCode}
            onComplete={finishEmail}
          />
          <div className="text-center text-xs text-muted-foreground">
            Didn't get the code?{" "}
            <button
              type="button"
              disabled={emailBusy}
              onClick={() => startEmail(emailAction)}
              className="font-semibold text-foreground hover:underline disabled:opacity-50"
            >
              Send a new code
            </button>
          </div>
          <DialogFooter className="gap-2 sm:gap-0">
            <Button type="button" variant="outline" className="rounded-full" disabled={emailBusy} onClick={closeEmail}>
              Cancel
            </Button>
            <Button type="button" className="rounded-full" disabled={emailBusy || emailCode.length !== 6} onClick={finishEmail}>
              {emailBusy && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />} Confirm
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Passkey dialog */}
      <Dialog open={passkeyOpen} onOpenChange={(open) => { if (!open) closePasskey(); }}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Add a passkey</DialogTitle>
            <DialogDescription>
              Use your device's fingerprint, face, screen lock, or a security key to sign in. Your browser will ask you to create the passkey.
            </DialogDescription>
          </DialogHeader>
          <div className="rounded-xl border border-border bg-muted/40 p-3 text-xs text-muted-foreground">
            Your passkey stays on your device. You can remove it here at any time.
          </div>
          {passkeyError && <p role="alert" className="text-sm text-destructive">{passkeyError}</p>}
          <DialogFooter className="gap-2 sm:gap-0">
            <Button type="button" variant="outline" className="rounded-full" disabled={passkeyBusy} onClick={closePasskey}>
              Cancel
            </Button>
            <Button type="button" className="rounded-full" disabled={passkeyBusy} onClick={addPasskey}>
              {passkeyBusy && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />}
              {passkeyBusy ? "Waiting for your device…" : "Create passkey"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
