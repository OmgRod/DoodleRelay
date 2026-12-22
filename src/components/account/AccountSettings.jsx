import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { ExternalLink, KeyRound, Link2, Lock, Moon, Shield, Sun, Unlink } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/lib/AuthContext";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";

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

export default function AccountSettings() {
  const { user, refresh } = useAuth();
  const [fullName, setFullName] = useState(user?.full_name || "");
  const [bio, setBio] = useState(user?.bio || "");
  const [isProfilePublic, setIsProfilePublic] = useState(user?.isProfilePublic ?? true);
  const [showDoodles, setShowDoodles] = useState(user?.showDoodles ?? true);
  const [showStats, setShowStats] = useState(user?.showStats ?? true);

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [saving, setSaving] = useState(false);
  const [pwSaving, setPwSaving] = useState(false);
  const [theme, setTheme] = useState(() => {
    if (typeof window === "undefined") return "light";
    return window.localStorage.getItem("doodlerelay_theme") === "dark" ? "dark" : "light";
  });

  if (!user) return null;

  const linked = new Set(user.linkedProviders || []);

  const toggleTheme = (next) => {
    setTheme(next);
    try {
      window.localStorage.setItem("doodlerelay_theme", next);
      document.documentElement.classList.toggle("dark", next === "dark");
    } catch { /* ignore */ }
  };

  const saveProfile = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch("/api/base44/auth/update-profile", {
        method: "POST",
        headers: authHeaders(),
        body: JSON.stringify({
          full_name: fullName,
          bio,
          isProfilePublic,
          showDoodles,
          showStats,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to save settings");
      await refresh();
      toast.success("Settings saved");
    } catch (err) {
      toast.error(err.message || "Failed to save settings");
    } finally {
      setSaving(false);
    }
  };

  const changePassword = async (e) => {
    e.preventDefault();
    setPwSaving(true);
    try {
      const res = await fetch("/api/base44/auth/change-password", {
        method: "POST",
        headers: authHeaders(),
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to update password");
      setCurrentPassword("");
      setNewPassword("");
      await refresh();
      toast.success("Password updated");
    } catch (err) {
      toast.error(err.message || "Failed to update password");
    } finally {
      setPwSaving(false);
    }
  };

  const linkProvider = (provider) => {
    const token =
      window.localStorage.getItem("doodlerelay_session_token") || window.localStorage.getItem("token") || "";
    window.location.assign(
      `/api/base44/auth/oauth-${provider}?returnTo=${encodeURIComponent("/account")}&linkToken=${encodeURIComponent(token)}`,
    );
  };

  const unlinkProvider = async (provider) => {
    try {
      const res = await fetch("/api/base44/auth/unlink-oauth", {
        method: "POST",
        headers: authHeaders(),
        body: JSON.stringify({ provider }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Unable to unlink provider");
      await refresh();
      toast.success(`Unlinked ${provider}`);
    } catch (err) {
      toast.error(err.message || "Unable to unlink provider");
    }
  };

  return (
    <section className="mt-8 space-y-6 rounded-2xl border border-border bg-card p-6 text-card-foreground">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold">Account &amp; Privacy Settings</h2>
          <p className="text-xs text-muted-foreground">Manage your public profile, privacy, linked accounts, and password.</p>
        </div>
        <Button variant="outline" size="sm" asChild className="rounded-full">
          <Link to="/u/$id" params={{ id: user.id }}>
            View public profile <ExternalLink className="ml-1.5 h-3.5 w-3.5" />
          </Link>
        </Button>
      </div>

      <form onSubmit={saveProfile} className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="display-name">Display name</Label>
            <Input
              id="display-name"
              type="text"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              maxLength={60}
              placeholder="Your display name"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="bio">Bio</Label>
            <Input
              id="bio"
              type="text"
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              maxLength={300}
              placeholder="A short bio for your profile"
            />
          </div>
        </div>

        <div className="space-y-3 rounded-xl border border-border bg-muted/40 p-4">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
            <Shield className="h-3.5 w-3.5" /> Profile Privacy
          </div>
          <div className="flex items-center justify-between gap-4">
            <Label htmlFor="privacy-public" className="cursor-pointer font-normal">Make my profile public</Label>
            <Switch id="privacy-public" checked={isProfilePublic} onCheckedChange={setIsProfilePublic} />
          </div>
          <div className="flex items-center justify-between gap-4">
            <Label htmlFor="privacy-doodles" className="cursor-pointer font-normal">Show my doodles on my public profile</Label>
            <Switch id="privacy-doodles" checked={showDoodles} onCheckedChange={setShowDoodles} />
          </div>
          <div className="flex items-center justify-between gap-4">
            <Label htmlFor="privacy-stats" className="cursor-pointer font-normal">Show my game stats on my public profile</Label>
            <Switch id="privacy-stats" checked={showStats} onCheckedChange={setShowStats} />
          </div>
        </div>

        <Button type="submit" disabled={saving} className="rounded-full">
          {saving ? "Saving…" : "Save settings"}
        </Button>
      </form>

      <div className="border-t border-border pt-5">
        <div className="mb-3 text-xs font-semibold text-muted-foreground">Appearance</div>
        <div className="inline-flex rounded-full border border-border bg-muted/50 p-1">
          <Button
            type="button"
            size="sm"
            variant={theme === "light" ? "default" : "ghost"}
            onClick={() => toggleTheme("light")}
            className="rounded-full"
          >
            <Sun className="mr-1.5 h-3.5 w-3.5" /> Light
          </Button>
          <Button
            type="button"
            size="sm"
            variant={theme === "dark" ? "default" : "ghost"}
            onClick={() => toggleTheme("dark")}
            className="rounded-full"
          >
            <Moon className="mr-1.5 h-3.5 w-3.5" /> Dark
          </Button>
        </div>
      </div>

      <div className="border-t border-border pt-5">
        <div className="mb-3 flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
          <Link2 className="h-3.5 w-3.5" /> Connected Services
        </div>
        <div className="grid gap-2.5 sm:grid-cols-3">
          {["google", "github", "discord"].map((provider) => {
            const isLinked = linked.has(provider);
            const label = provider.charAt(0).toUpperCase() + provider.slice(1);
            return (
              <div
                key={provider}
                className="flex items-center justify-between rounded-xl border border-border bg-muted/30 px-3.5 py-2.5"
              >
                <div>
                  <div className="text-sm font-semibold">{label}</div>
                  <div className={`text-xs ${isLinked ? "text-emerald-500 font-medium" : "text-muted-foreground"}`}>
                    {isLinked ? "Connected" : "Not connected"}
                  </div>
                </div>
                {isLinked ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="destructive"
                    onClick={() => unlinkProvider(provider)}
                    className="h-7 rounded-full px-2.5 text-xs"
                  >
                    <Unlink className="mr-1 h-3 w-3" /> Unlink
                  </Button>
                ) : (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => linkProvider(provider)}
                    className="h-7 rounded-full px-2.5 text-xs"
                  >
                    <Link2 className="mr-1 h-3 w-3" /> Connect
                  </Button>
                )}
              </div>
            );
          })}
        </div>
      </div>

      <form onSubmit={changePassword} className="border-t border-border pt-5 space-y-3">
        <div className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
          <KeyRound className="h-3.5 w-3.5" /> {user.hasPassword ? "Change Password" : "Set a Password"}
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          {user.hasPassword && (
            <Input
              type="password"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              placeholder="Current password"
              required
            />
          )}
          <Input
            type="password"
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            placeholder="New password (min 8 chars)"
            minLength={8}
            required
          />
        </div>
        <Button type="submit" variant="outline" disabled={pwSaving} className="rounded-full">
          <Lock className="mr-1.5 h-3.5 w-3.5" /> {pwSaving ? "Updating…" : "Update password"}
        </Button>
      </form>
    </section>
  );
}
