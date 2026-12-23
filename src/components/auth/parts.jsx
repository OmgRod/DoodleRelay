import { Link } from "@tanstack/react-router";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { GoogleIcon } from "./GoogleIcon";
import { GitHubIcon } from "./GitHubIcon";
import { DiscordIcon } from "./DiscordIcon";
import { signInWithProvider } from "@/lib/authMfaFlow";
import { returnToSearch } from "@/lib/authReturnTo";

// Small pieces the auth pages share.

export function AuthError({ children }) {
  if (!children) return null;
  return (
    <div role="alert" className="mb-4 rounded-lg bg-destructive/10 p-3 text-sm text-destructive">
      {children}
    </div>
  );
}

export function SubmitButton({ busy, busyLabel, children, ...props }) {
  return (
    <Button type="submit" className="h-12 w-full font-medium" disabled={busy} {...props}>
      {busy ? (
        <>
          <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />
          {busyLabel}
        </>
      ) : (
        children
      )}
    </Button>
  );
}

const OAUTH_PROVIDERS = [
  { id: "google", label: "Google", flag: "enable_google_login", Icon: GoogleIcon },
  { id: "github", label: "GitHub", flag: "enable_github_login", Icon: GitHubIcon },
  { id: "discord", label: "Discord", flag: "enable_discord_login", Icon: DiscordIcon },
];

// Only providers whose client id and secret are set in .env are offered.
export function oauthProviders(config) {
  return OAUTH_PROVIDERS.filter((provider) => config?.[provider.flag]);
}

export function hasOAuthProviders(config) {
  return oauthProviders(config).length > 0;
}

export function OAuthButtons({ config, returnTo, onError }) {
  const providers = oauthProviders(config);
  if (!providers.length) return null;
  return (
    <div className="mb-6 space-y-2.5">
      {providers.map(({ id, label, Icon }) => (
        <Button
          key={id}
          type="button"
          variant="outline"
          className="h-12 w-full text-sm font-medium"
          onClick={() =>
            signInWithProvider(id, returnTo).catch((err) => onError?.(err.message || `Unable to sign in with ${label}`))
          }
        >
          <Icon className="mr-2 h-5 w-5" />
          Continue with {label}
        </Button>
      ))}
    </div>
  );
}

export function SignupTermsNotice({ className = "" }) {
  return (
    <p className={`text-xs leading-relaxed text-muted-foreground ${className}`}>
      By creating an account and using Doodle Relay, you agree to our{" "}
      <Link to="/terms" className="font-medium text-foreground underline underline-offset-2 hover:text-primary">
        Terms of Service
      </Link>{" "}
      and{" "}
      <Link to="/privacy" className="font-medium text-foreground underline underline-offset-2 hover:text-primary">
        Privacy Policy
      </Link>
      .
    </p>
  );
}

export function OrDivider() {
  return (
    <div className="relative mb-6">
      <div className="absolute inset-0 flex items-center">
        <div className="w-full border-t border-border" />
      </div>
      <div className="relative flex justify-center text-xs uppercase">
        <span className="bg-card px-3 text-muted-foreground">or</span>
      </div>
    </div>
  );
}

// A link between auth screens that carries the way back (?returnTo=) along.
export function AuthLink({ to, returnTo, className = "font-medium text-primary hover:underline", children }) {
  return (
    <Link to={to} search={returnToSearch(returnTo)} className={className}>
      {children}
    </Link>
  );
}
