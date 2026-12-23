import { useEffect, useState } from "react";
import { KeyRound, Loader2, Mail, ShieldCheck, Smartphone, Trash2 } from "lucide-react";
import { startRegistration } from "@simplewebauthn/browser";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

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
// (email codes are only offered when the server has Resend configured in .env).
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

  const [passkeyBusy, setPasskeyBusy] = useState(false);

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

  const addPasskey = async () => {
    if (typeof window === "undefined" || !window.PublicKeyCredential) {
      toast.error("This browser does not support passkeys.");
      return;
    }
    setPasskeyBusy(true);
    try {
      const optionsData = await api("passkeys/register-options", {});
      const response = await startRegistration({ optionsJSON: optionsData.options });
      await api("passkeys/register-verify", { response, token: optionsData.token, name: "Passkey" });
      await load();
      toast.success("Passkey added");
    } catch (err) {
      const message = err?.name === "NotAllowedError" ? "Passkey setup was cancelled." : err.message || "Could not add the passkey.";
      toast.error(message);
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
                      ? "Enabled — a 6-digit code is required at sign-in."
                      : "Use Google Authenticator, Aegis, 1Password or any TOTP app."}
                  </div>
                </div>
              </div>
              {!status.totpEnabled ? (
                <Button type="button" size="sm" variant="outline" className="h-7 rounded-full px-2.5 text-xs" disabled={totpBusy} onClick={startTotp}>
                  {totpBusy && <Loader2 className="mr-1 h-3 w-3 animate-spin" />} Enable
                </Button>
              ) : !totpDisableOpen ? (
                <Button type="button" size="sm" variant="ghost" className="h-7 rounded-full px-2.5 text-xs" onClick={() => setTotpDisableOpen(true)}>
                  Disable
                </Button>
              ) : null}
            </div>

            {totpSetup && (
              <div className="mt-4 space-y-3 border-t border-border pt-4">
                <div className="flex flex-col items-center gap-2 text-xs">
                  <p className="font-medium">Scan this QR code with your authenticator app</p>
                  {totpSetup.qr_code && (
                    <img src={totpSetup.qr_code} alt="Authenticator QR code" className="h-36 w-36 rounded-lg border border-border bg-white p-1" />
                  )}
                  <p className="text-muted-foreground">Can't scan it? Enter this key:</p>
                  <code className="break-all rounded-lg border border-border bg-background px-3 py-1.5 text-center font-mono tracking-wider">
                    {totpSetup.secret_formatted}
                  </code>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="totp-setup-code" className="text-xs">Code from the app</Label>
                  <Input
                    id="totp-setup-code"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    maxLength={6}
                    placeholder="123456"
                    value={totpCode}
                    onChange={(e) => setTotpCode(e.target.value.replace(/\D/g, ""))}
                    className="h-9 max-w-[10rem] font-mono"
                  />
                </div>
                <div className="flex gap-2">
                  <Button type="button" size="sm" className="h-8 rounded-full text-xs" disabled={totpBusy || totpCode.length !== 6} onClick={enableTotp}>
                    {totpBusy && <Loader2 className="mr-1 h-3 w-3 animate-spin" />} Verify &amp; turn on
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="h-8 rounded-full text-xs"
                    disabled={totpBusy}
                    onClick={() => { setTotpSetup(null); setTotpCode(""); }}
                  >
                    Cancel
                  </Button>
                </div>
              </div>
            )}

            {status.totpEnabled && totpDisableOpen && (
              <div className="mt-4 space-y-2 border-t border-border pt-4">
                <Label htmlFor="totp-disable-code" className="text-xs">Enter a current code from your app to turn it off</Label>
                <div className="flex flex-wrap items-center gap-2">
                  <Input
                    id="totp-disable-code"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    maxLength={6}
                    placeholder="123456"
                    value={totpDisableCode}
                    onChange={(e) => setTotpDisableCode(e.target.value.replace(/\D/g, ""))}
                    className="h-9 max-w-[10rem] font-mono"
                  />
                  <Button type="button" size="sm" variant="destructive" className="h-8 rounded-full text-xs" disabled={totpBusy || totpDisableCode.length !== 6} onClick={disableTotp}>
                    {totpBusy && <Loader2 className="mr-1 h-3 w-3 animate-spin" />} Turn off
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    className="h-8 rounded-full text-xs"
                    disabled={totpBusy}
                    onClick={() => { setTotpDisableOpen(false); setTotpDisableCode(""); }}
                  >
                    Cancel
                  </Button>
                </div>
              </div>
            )}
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
              <Button type="button" size="sm" variant="outline" className="h-7 rounded-full px-2.5 text-xs" disabled={passkeyBusy} onClick={addPasskey}>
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
                        ? "Enabled — a 6-digit code is emailed to you at sign-in."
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
              {emailAction && (
                <div className="mt-4 space-y-2 border-t border-border pt-4">
                  <Label htmlFor="email-mfa-code" className="text-xs">
                    Enter the 6-digit code we sent to your email {emailAction === "enable" ? "to turn email codes on" : "to turn email codes off"}
                  </Label>
                  <div className="flex flex-wrap items-center gap-2">
                    <Input
                      id="email-mfa-code"
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      maxLength={6}
                      placeholder="123456"
                      value={emailCode}
                      onChange={(e) => setEmailCode(e.target.value.replace(/\D/g, ""))}
                      className="h-9 max-w-[10rem] font-mono"
                    />
                    <Button type="button" size="sm" className="h-8 rounded-full text-xs" disabled={emailBusy || emailCode.length !== 6} onClick={finishEmail}>
                      {emailBusy && <Loader2 className="mr-1 h-3 w-3 animate-spin" />} Confirm
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      className="h-8 rounded-full text-xs"
                      disabled={emailBusy}
                      onClick={() => { setEmailAction(null); setEmailToken(""); setEmailCode(""); }}
                    >
                      Cancel
                    </Button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
