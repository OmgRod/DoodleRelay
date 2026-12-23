import { useState, useRef } from "react";
import { Link } from "@tanstack/react-router";
import { ExternalLink, KeyRound, Link2, Lock, Moon, Shield, Sun, Unlink, Image, ImageOff, Upload, X } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/lib/AuthContext";
import UserAvatar from "@/components/account/UserAvatar";
import TwoFactorSettings from "@/components/account/TwoFactorSettings";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { hasProfanity } from "@/lib/profanity";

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
  const [profileImage, setProfileImage] = useState(user?.profileImage || "");
  const [profileVisibility, setProfileVisibility] = useState(
    user?.profileVisibility ?? (user?.isProfilePublic === false ? "private" : "public"),
  );
  const [showDoodles, setShowDoodles] = useState(user?.showDoodles ?? true);
  const [showStats, setShowStats] = useState(user?.showStats ?? true);
  const [likesPublic, setLikesPublic] = useState(user?.likesPublic ?? true);

  const fileInputRef = useRef(null);
  const [isDragging, setIsDragging] = useState(false);

  const handleFile = (file) => {
    if (!file || !file.type.startsWith("image/")) {
      toast.error("Please select a valid image file");
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      toast.error("Image file must be under 5MB");
      return;
    }
    const reader = new FileReader();
    reader.onload = (e) => {
      setProfileImage(e.target.result);
      toast.success("Profile picture loaded! Click 'Save settings' below to apply.");
    };
    reader.readAsDataURL(file);
  };

  const handleDrop = (e) => {
    e.preventDefault();
    setIsDragging(false);
    if (e.dataTransfer.files?.[0]) {
      handleFile(e.dataTransfer.files[0]);
    }
  };

  const handleDragOver = (e) => {
    e.preventDefault();
    setIsDragging(true);
  };

  const handleDragLeave = () => {
    setIsDragging(false);
  };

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
    if (hasProfanity(fullName) || hasProfanity(bio)) {
      toast.error("Please keep your name and bio clean — remove offensive words.");
      return;
    }
    setSaving(true);
    try {
      const res = await fetch("/api/base44/auth/update-profile", {
        method: "POST",
        headers: authHeaders(),
        body: JSON.stringify({
          full_name: fullName,
          bio,
          profileImage,
          profileVisibility,
          showDoodles,
          showStats,
          likesPublic,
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

      <div
        className={`space-y-3 rounded-xl border p-4 transition ${isDragging ? "border-grape bg-grape/5" : "border-border bg-muted/40"}`}
        onDrop={handleDrop}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
            <Image className="h-3.5 w-3.5" /> Profile picture
          </div>
          {profileImage && (
            <button
              type="button"
              onClick={() => setProfileImage("")}
              className="inline-flex items-center gap-1 text-[0.65rem] text-berry hover:underline"
            >
              <X className="h-3 w-3" /> Remove picture
            </button>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-4">
          <input
            type="file"
            ref={fileInputRef}
            onChange={(e) => e.target.files?.[0] && handleFile(e.target.files[0])}
            accept="image/*"
            className="hidden"
          />
          <div
            onClick={() => fileInputRef.current?.click()}
            className="group relative flex h-16 w-16 cursor-pointer items-center justify-center overflow-hidden rounded-full border-2 border-dashed border-border bg-ink/5 transition hover:border-grape hover:bg-grape/10"
            title="Click or drag & drop image to upload"
          >
            {profileImage ? (
              <img src={profileImage} alt="Profile" className="h-full w-full object-cover" />
            ) : (
              <UserAvatar profileImage={null} name={user.full_name || user.email || "You"} size={7} className="h-16 w-16" />
            )}
            <div className="absolute inset-0 flex items-center justify-center bg-black/40 opacity-0 transition group-hover:opacity-100">
              <Upload className="h-5 w-5 text-white" />
            </div>
          </div>
          <div className="flex-1 space-y-2 min-w-[200px]">
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-8 text-xs rounded-full"
                onClick={() => fileInputRef.current?.click()}
              >
                <Upload className="mr-1.5 h-3.5 w-3.5" /> Upload from PC
              </Button>
              <span className="text-[0.65rem] text-muted-foreground">or drag &amp; drop image here</span>
            </div>
            <div>
              <Label htmlFor="profile-image-url" className="text-xs font-normal">Or paste image URL</Label>
              <Input
                id="profile-image-url"
                type="text"
                value={profileImage}
                onChange={(e) => setProfileImage(e.target.value)}
                placeholder="https://example.com/avatar.png"
                className="h-8 text-xs mt-1"
              />
            </div>
          </div>
        </div>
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
            <div>
              <Label htmlFor="privacy-visibility" className="cursor-pointer font-normal">
                Who can see my profile?
              </Label>
              <p className="text-[0.65rem] text-muted-foreground">
                Public: everyone. Friends only: players who follow each other. Private: only you.
              </p>
            </div>
            <Select value={profileVisibility} onValueChange={setProfileVisibility}>
              <SelectTrigger id="privacy-visibility" className="w-36 shrink-0">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="public">Public</SelectItem>
                <SelectItem value="friends">Friends only</SelectItem>
                <SelectItem value="private">Private</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="flex items-center justify-between gap-4">
            <Label htmlFor="privacy-doodles" className="cursor-pointer font-normal">Show my doodles on my public profile</Label>
            <Switch id="privacy-doodles" checked={showDoodles} onCheckedChange={setShowDoodles} />
          </div>
          <div className="flex items-center justify-between gap-4">
            <Label htmlFor="privacy-stats" className="cursor-pointer font-normal">Show my game stats on my public profile</Label>
            <Switch id="privacy-stats" checked={showStats} onCheckedChange={setShowStats} />
          </div>
          <div className="flex items-center justify-between gap-4">
            <div>
              <Label htmlFor="privacy-likes" className="cursor-pointer font-normal">
                Tell doodle creators when I like their doodle
              </Label>
              <p className="text-[0.65rem] text-muted-foreground">
                When off, your likes are private: no notification is sent to the creator.
              </p>
            </div>
            <Switch id="privacy-likes" checked={likesPublic} onCheckedChange={setLikesPublic} />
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

      <TwoFactorSettings />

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
