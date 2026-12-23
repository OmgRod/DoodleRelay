import { Gift, Lock, Mail, UserPlus } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { base44 } from "@/api/base44Client";
import { AuthLayout } from "@/components/auth/AuthLayout";
import { MfaFlow } from "@/components/auth/MfaFlow";
import { MfaScreen, useAppInfo } from "@/components/auth/MfaParts";
import { BreachedPasswordNote, PasswordRequirements } from "@/components/auth/PasswordPolicy";
import { AuthError, AuthLink, OAuthButtons, OrDivider, SignupTermsNotice, SubmitButton, hasOAuthProviders } from "@/components/auth/parts";
import { Input } from "@/components/ui/input";
import { REGEXP_ONLY_DIGITS } from "input-otp";
import { InputOTP, InputOTPGroup, InputOTPSlot } from "@/components/ui/input-otp";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { getAppParams } from "@/lib/app-params";
import { passwordErrorMessage, passwordRules, UNMET_POLICY_MESSAGE } from "@/lib/passwordPolicy";
import { safeReturnTo } from "@/lib/authReturnTo";
import { AFFILIATE_REWARD } from "@/lib/progression";
import TopNav from "@/components/TopNav";

// On a private app a new address becomes an access request: the proven code confirms it for the owner.
async function submitAccessRequest(confirmationToken) {
  const { appId } = getAppParams();
  if (!/^[a-f0-9]{24}$/i.test(appId)) throw new Error("Invalid app ID");
  const response = await fetch(`/api/apps/${appId}/access-requests`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ confirmation_token: confirmationToken }),
  });
  if (!response.ok) {
    const { detail } = await response.json().catch(() => ({}));
    throw new Error(detail || "Could not send your access request. Please try again.");
  }
}

const isAlreadyVerified = (err) => err?.status === 400 && /already verified/i.test(err?.message ?? "");

/**
 * The /register page: register → OTP → verifyOtp → setToken. Registration alone
 * does not sign the user in (the account is unverified), so the code step is never
 * skipped and loginViaEmailPassword is never called right after register.
 */
export function RegisterPage() {
  const returnTo = safeReturnTo();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [otpCode, setOtpCode] = useState("");
  const [step, setStep] = useState("form");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [mfaChallenge, setMfaChallenge] = useState(null);
  // Kept once the code is spent, so a failed submit retries only the submit.
  const [confirmationToken, setConfirmationToken] = useState(null);
  const [breached, setBreached] = useState(false);
  const [refCode, setRefCode] = useState("");
  const [inviteCode, setInviteCode] = useState("");
  const [showInvite, setShowInvite] = useState(false);
  const appInfo = useAppInfo();
  const authConfig = appInfo?.auth_config;
  const rules = passwordRules(appInfo?.password_policy, password);

  useEffect(() => {
    const raw = new URLSearchParams(window.location.search).get("ref");
    if (raw) {
      const clean = raw.trim().toUpperCase().slice(0, 32);
      setRefCode(clean);
      setInviteCode(clean);
    }
  }, []);

  const activeRef = (refCode || inviteCode).trim().toUpperCase().slice(0, 32);

  async function register(e) {
    e.preventDefault();
    setError("");
    if (!rules.every((rule) => rule.met)) {
      setError(UNMET_POLICY_MESSAGE);
      return;
    }
    if (password !== confirm) {
      setError("Passwords do not match");
      return;
    }
    setBusy(true);
    try {
      const result = await base44.auth.register({ email, password, ref: activeRef || undefined });
      setBreached(Boolean(result?.password_breached));
      setStep("otp");
    } catch (err) {
      setError(passwordErrorMessage(err, rules, "Registration failed"));
    } finally {
      setBusy(false);
    }
  }

  async function verify(e) {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      if (confirmationToken) {
        await submitAccessRequest(confirmationToken);
        setStep("access_requested");
        setBusy(false);
        return;
      }
      const result = await base44.auth.verifyOtp({ email, otpCode });
      if (result?.mfa_required) {
        setMfaChallenge(result);
        return;
      }
      if (result?.pending_approval) {
        setConfirmationToken(result.confirmation_token);
        await submitAccessRequest(result.confirmation_token);
        setStep("access_requested");
        setBusy(false);
        return;
      }
      if (result?.access_token) base44.auth.setToken(result.access_token);
      // Verified, with a breach warning the user hasn't seen yet: they read it before going on.
      if (result?.password_breached && !breached) {
        setStep("verified_with_note");
        setBusy(false);
        return;
      }
      window.location.href = returnTo;
    } catch (err) {
      // Verified server-side but the answer never arrived: the code is spent and
      // there is no token, so the only way forward is a normal sign-in.
      if (isAlreadyVerified(err)) setStep("already_verified");
      else setError(err.message || "Invalid verification code");
      setBusy(false);
    }
  }

  async function resend() {
    setError("");
    setConfirmationToken(null);
    try {
      await base44.auth.resendOtp(email);
      toast("Code sent", { description: "Check your email for the new code." });
    } catch (err) {
      if (isAlreadyVerified(err)) setStep("already_verified");
      else setError(err.message || "Failed to resend code");
    }
  }

  // The account is verified; the second sign-in step replaces the whole page and finishes signing in.
  if (mfaChallenge) {
    return (
      <div className="flex min-h-screen flex-col bg-background">
        <TopNav />
        <div className="flex flex-1 items-center justify-center">
          <MfaScreen><MfaFlow challenge={mfaChallenge} returnTo={returnTo} /></MfaScreen>
        </div>
      </div>
    );
  }

  if (step === "access_requested") {
    return (
      <AuthLayout nav={<TopNav />} icon={UserPlus} title="Access requested" subtitle={`We'll email ${email} when the app owner approves it.`}>
        <AuthLink to="/login" returnTo={returnTo} className="block text-center text-sm font-medium text-primary hover:underline">
          Back to sign in
        </AuthLink>
      </AuthLayout>
    );
  }

  if (step === "already_verified") {
    return (
      <AuthLayout nav={<TopNav />} icon={UserPlus} title="Create your account" subtitle="Sign up to get started">
        <p className="mb-4 text-sm text-muted-foreground">
          <span className="font-medium text-foreground">{email}</span> is already verified. Sign in to continue.
        </p>
        <AuthLink to="/login" returnTo={returnTo} className="inline-flex h-12 w-full items-center justify-center rounded-md bg-primary text-sm font-medium text-primary-foreground hover:bg-primary/90">
          Sign in
        </AuthLink>
      </AuthLayout>
    );
  }

  if (step === "verified_with_note") {
    return (
      <AuthLayout nav={<TopNav />} icon={UserPlus} title="Email verified" subtitle="Your account is ready">
        <BreachedPasswordNote />
        <Button className="h-12 w-full font-medium" onClick={() => { window.location.href = returnTo; }}>
          Continue
        </Button>
      </AuthLayout>
    );
  }

  if (step === "otp") {
    return (
      <AuthLayout nav={<TopNav />} icon={UserPlus} title="Create your account" subtitle="Sign up to get started">
        <form onSubmit={verify}>
          <p className="mb-4 text-sm text-muted-foreground">
            We sent a 6-digit code to <span className="font-medium text-foreground">{email}</span>.
          </p>
          {activeRef && (
            <p className="mb-4 rounded-xl border border-sunny/60 bg-sunny/15 p-3 text-xs text-ink/75">
              Verify your email to claim your invite bonus: +{AFFILIATE_REWARD.xp} XP and +{AFFILIATE_REWARD.points} Points.
            </p>
          )}
          <AuthError>{error}</AuthError>
          {breached && <BreachedPasswordNote />}
          {/* Codes read left-to-right in every language, also on an RTL page. */}
          <div dir="ltr" className="mb-6 flex justify-center">
            <InputOTP maxLength={6} pattern={REGEXP_ONLY_DIGITS} pasteTransformer={(text) => text.replace(/\D/g, "")} value={otpCode} onChange={setOtpCode} autoFocus autoComplete="one-time-code">
              <InputOTPGroup>
                {[0, 1, 2, 3, 4, 5].map((i) => (
                  <InputOTPSlot key={i} index={i} />
                ))}
              </InputOTPGroup>
            </InputOTP>
          </div>
          <SubmitButton busy={busy} busyLabel="Verifying..." disabled={busy || otpCode.length < 6}>
            Verify
          </SubmitButton>
          <p className="mt-4 text-center text-sm text-muted-foreground">
            Didn't receive the code?{" "}
            <button type="button" onClick={resend} className="font-medium text-primary hover:underline">
              Resend
            </button>
          </p>
        </form>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout nav={<TopNav />} icon={UserPlus} title="Create your account" subtitle="Sign up to get started">
      <SignupTermsNotice className="mb-5" />
      {hasOAuthProviders(authConfig) && (
        <>
          <OAuthButtons config={authConfig} returnTo={returnTo} onError={setError} />
          <OrDivider />
        </>
      )}
      <AuthError>{error}</AuthError>
      {activeRef && (
        <div className="mb-4 flex items-start gap-2 rounded-xl border border-sunny/60 bg-sunny/15 p-3 text-xs text-ink/75">
          <Gift className="mt-0.5 h-4 w-4 shrink-0 text-grape" />
          <span>
            A friend invited you! Verify your email to get a free welcome bonus of{" "}
            <strong>+{AFFILIATE_REWARD.xp} XP</strong> and <strong>+{AFFILIATE_REWARD.points} Points</strong>.
          </span>
        </div>
      )}
      <form onSubmit={register} className="space-y-4">
        <div className="space-y-2">
          <Label htmlFor="register-email">Email</Label>
          <div className="relative">
            <Mail className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
            <Input id="register-email" type="email" autoComplete="email" autoFocus placeholder="you@example.com" value={email} onChange={(e) => setEmail(e.target.value)} className="h-12 pl-10" disabled={busy} required />
          </div>
        </div>
        <div className="space-y-2">
          <Label htmlFor="register-password">Password</Label>
          <div className="relative">
            <Lock className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
            <Input id="register-password" type="password" autoComplete="new-password" placeholder="••••••••" value={password} onChange={(e) => setPassword(e.target.value)} className="h-12 pl-10" disabled={busy} aria-describedby={rules.length ? "register-password-requirements" : undefined} required />
          </div>
          <PasswordRequirements id="register-password-requirements" rules={rules} />
        </div>
        <div className="space-y-2">
          <Label htmlFor="register-confirm">Confirm password</Label>
          <div className="relative">
            <Lock className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
            <Input id="register-confirm" type="password" autoComplete="new-password" placeholder="••••••••" value={confirm} onChange={(e) => setConfirm(e.target.value)} className="h-12 pl-10" disabled={busy} required />
          </div>
        </div>
        {refCode && !showInvite ? (
          <p className="text-[0.7rem] text-muted-foreground">
            Invite code <span className="font-mono font-semibold text-foreground">{refCode}</span> applied.{" "}
            <button
              type="button"
              onClick={() => {
                setRefCode("");
                setShowInvite(true);
              }}
              className="underline hover:text-foreground"
            >
              Change
            </button>
          </p>
        ) : showInvite ? (
          <div className="space-y-1.5">
            <Label htmlFor="register-invite" className="text-xs font-normal text-muted-foreground">
              Invite code (optional)
            </Label>
            <Input
              id="register-invite"
              type="text"
              autoComplete="off"
              placeholder="Friend's invite code"
              value={inviteCode}
              onChange={(e) => setInviteCode(e.target.value.toUpperCase().slice(0, 32))}
              className="h-10 font-mono text-sm uppercase"
              disabled={busy}
            />
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setShowInvite(true)}
            className="text-xs font-medium text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
          >
            Have an invite code?
          </button>
        )}
        <SubmitButton busy={busy} busyLabel="Creating account...">
          Create account
        </SubmitButton>
      </form>
      <p className="mt-6 text-center text-sm text-muted-foreground">
        Already have an account?{" "}
        <AuthLink to="/login" returnTo={returnTo}>
          Log in
        </AuthLink>
      </p>
    </AuthLayout>
  );
}
