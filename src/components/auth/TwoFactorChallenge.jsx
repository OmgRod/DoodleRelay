import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Loader2, KeyRound, Mail, Smartphone } from "lucide-react";
import { startAuthentication } from "@simplewebauthn/browser";
import { base44 } from "@/api/base44Client";
import { CodeField, MfaHeader } from "@/components/auth/MfaParts";

const METHOD_INFO = {
  totp: { label: "Authenticator app", icon: Smartphone },
  passkey: { label: "Passkey", icon: KeyRound },
  email: { label: "Email code", icon: Mail },
};

async function post(path, body) {
  const res = await fetch(`/api/base44/auth/${path}`, {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "Something went wrong. Try again.");
  return data;
}

// Second sign-in step for accounts with two-factor authentication on.
// Handles an authenticator app code, an email code, or a passkey.
export default function TwoFactorChallenge({ challenge, returnTo }) {
  const methods = challenge?.mfa_methods || [];
  const first = methods.includes("totp") ? "totp" : methods.includes("passkey") ? "passkey" : methods[0] || "totp";
  const [method, setMethod] = useState(first);
  const [code, setCode] = useState("");
  const [codeToken, setCodeToken] = useState("");
  const [sending, setSending] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const finish = (result) => {
    base44.auth.setToken(result.access_token);
    window.location.href = returnTo || "/";
  };

  const sendEmailCode = async (targetMethod = "email") => {
    setError("");
    setSending(true);
    try {
      const data = await post("mfa/email/send", { challenge_token: challenge.challenge_token });
      setCodeToken(data.token);
      setCode("");
      if (targetMethod === "email") setMethod("email");
    } catch (err) {
      setError(err.message || "Could not send the email code.");
    } finally {
      setSending(false);
    }
  };

  useEffect(() => {
    if (method === "email" && !codeToken && !sending) sendEmailCode("email");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [method]);

  const verifyCode = async (value = code) => {
    if (busy || value.length < 6) return;
    setError("");
    setBusy(true);
    try {
      const payload = { challenge_token: challenge.challenge_token, method, code: value };
      if (method === "email") payload.code_token = codeToken;
      finish(await post("mfa/verify", payload));
    } catch (err) {
      setError(err.message || "Invalid code. Try again.");
      setCode("");
      setBusy(false);
    }
  };

  const signInWithPasskey = async () => {
    setError("");
    setBusy(true);
    try {
      const optionsData = await post("passkeys/login-options", { challenge_token: challenge.challenge_token });
      const response = await startAuthentication({ optionsJSON: optionsData.options });
      finish(await post("passkeys/login-verify", { response, token: optionsData.token }));
    } catch (err) {
      setError(err.message || "Passkey sign-in failed. Try another method.");
      setBusy(false);
    }
  };

  useEffect(() => {
    if (method === "passkey" && !busy) signInWithPasskey();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [method]);

  const otherMethods = methods.filter((m) => m !== method);

  return (
    <div className="session-record-block">
      <MfaHeader title="Verify your identity" description="Two-factor authentication is on for this account." />
      <div className="space-y-4">
        {error && (
          <div role="alert" className="rounded-lg bg-destructive/10 p-3 text-center text-sm text-destructive">
            {error}
          </div>
        )}

        {method === "totp" && (
          <>
            <p className="text-center text-sm text-muted-foreground">Enter the code from your authenticator app</p>
            <CodeField
              id="two-factor-code"
              value={code}
              onChange={(v) => { setCode(v); if (v.length === 6) verifyCode(v); }}
              onComplete={verifyCode}
            />
            <Button className="h-12 w-full font-medium" disabled={busy || code.length < 6} onClick={() => verifyCode()}>
              {busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              {busy ? "Verifying..." : "Verify"}
            </Button>
          </>
        )}

        {method === "email" && (
          <>
            <p className="text-center text-sm text-muted-foreground">
              {sending || !codeToken ? "Sending a code to your email..." : "Enter the 6-digit code we sent to your email"}
            </p>
            {(sending || !codeToken) && !error && <Loader2 className="mx-auto h-5 w-5 animate-spin text-muted-foreground" />}
            {codeToken && (
              <>
                <CodeField
                  id="two-factor-email-code"
                  value={code}
                  onChange={(v) => { setCode(v); if (v.length === 6) verifyCode(v); }}
                  onComplete={verifyCode}
                />
                <Button className="h-12 w-full font-medium" disabled={busy || code.length < 6} onClick={() => verifyCode()}>
                  {busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                  {busy ? "Verifying..." : "Verify"}
                </Button>
                <p className="text-center text-sm text-muted-foreground">
                  Didn't get the code?{" "}
                  <button
                    type="button"
                    disabled={sending}
                    onClick={() => sendEmailCode("email")}
                    className="font-semibold text-foreground hover:underline disabled:opacity-50"
                  >
                    Send a new code
                  </button>
                </p>
              </>
            )}
          </>
        )}

        {method === "passkey" && (
          <div className="space-y-3 text-center">
            <Loader2 className="mx-auto h-5 w-5 animate-spin text-muted-foreground" />
            <p className="text-sm text-muted-foreground">Waiting for your passkey...</p>
            <Button variant="outline" className="w-full" disabled={busy} onClick={signInWithPasskey}>
              Try the passkey again
            </Button>
          </div>
        )}

        {otherMethods.length > 0 && (
          <div className="space-y-2 border-t border-border pt-4">
            {otherMethods.map((m) => {
              const Info = METHOD_INFO[m] || METHOD_INFO.totp;
              const Icon = Info.icon;
              return (
                <Button
                  key={m}
                  variant="outline"
                  className="w-full"
                  onClick={() => {
                    setError("");
                    setCode("");
                    setCodeToken("");
                    setMethod(m);
                  }}
                >
                  <Icon className="mr-2 h-4 w-4" /> Use {Info.label}
                </Button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
