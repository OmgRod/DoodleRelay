import { useEffect, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { Coins, Crown, Flag, Lock, Sparkles, Star, UserCheck, UserPlus } from "lucide-react";
import { toast } from "sonner";
import TopNav from "@/components/TopNav";
import ReportDialog from "@/components/ReportDialog";
import DoodleTile from "@/components/account/DoodleTile";
import UserAvatar from "@/components/account/UserAvatar";
import { useAuth } from "@/lib/AuthContext";
import { frameClass, levelProgress, titleName } from "@/lib/progression";

export const Route = createFileRoute("/u/$id")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Player Profile - Doodle Relay" },
      { property: "og:title", content: "Player Profile - Doodle Relay" },
      { property: "og:description", content: "View this player's doodles and game stats on Doodle Relay." },
      { property: "og:type", content: "profile" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: PublicProfilePage,
});

function PublicProfilePage() {
  const { id } = Route.useParams();
  const { user } = useAuth();
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [followBusy, setFollowBusy] = useState(false);

  const toggleFollow = async () => {
    if (!user || followBusy) return;
    setFollowBusy(true);
    try {
      const token =
        window.localStorage.getItem("doodlerelay_session_token") || window.localStorage.getItem("token");
      const res = await fetch("/api/base44/auth/follow", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ targetUserId: id }),
      });
      const data = await res.json();
      if (res.ok) {
        setProfile((prev) => (prev ? {
          ...prev,
          isFollowing: data.following,
          isFollowedBy: data.isFollowedBy,
          isFriend: data.isFriend,
        } : prev));
      }
    } finally {
      setFollowBusy(false);
    }
  };

  useEffect(() => {
    let alive = true;
    const token =
      typeof window !== "undefined"
        ? window.localStorage.getItem("doodlerelay_session_token") || window.localStorage.getItem("token")
        : null;
    fetch(`/api/base44/auth/profile-${encodeURIComponent(id)}`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    })
      .then(async (res) => {
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Profile not found");
        return data.profile;
      })
      .then((p) => {
        if (alive) {
          setProfile(p);
          setLoading(false);
        }
      })
      .catch((err) => {
        if (alive) {
          setError(err.message);
          setLoading(false);
        }
      });
    return () => {
      alive = false;
    };
  }, [id]);

  return (
    <div className="min-h-screen bg-background">
      <TopNav />
      <div className="mx-auto max-w-4xl px-4 py-6 sm:px-6">
        {loading && <p className="mt-4 text-sm text-ink/55">Loading profile…</p>}
        {error && <p className="mt-8 text-sm text-red-600">{error}</p>}

        {!loading && profile && (
          <div className="mt-6 space-y-6">
            <div className="rounded-2xl border border-ink/10 bg-white p-6">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="flex items-center gap-4">
                  <div className={`relative flex h-14 w-14 items-center justify-center rounded-full bg-ink/10 text-ink ${frameClass(profile.equipped?.frame)}`}>
                    <UserAvatar
                      profileImage={profile.profileImage}
                      name={profile.full_name}
                      size={14}
                      className="h-14 w-14"
                    />
                    <span
                      title={profile.isOnline ? "Online" : "Offline"}
                      className={`absolute bottom-0 right-0 h-3.5 w-3.5 rounded-full border-2 border-white ${
                        profile.isOnline ? "bg-emerald-500" : "bg-ink/25"
                      }`}
                    />
                  </div>
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h1 className="font-display text-2xl font-bold text-ink">{profile.full_name}</h1>
                      <span className={`text-xs font-medium ${profile.isOnline ? "text-emerald-600" : "text-ink/45"}`}>
                        {profile.isOnline ? "Online" : "Offline"}
                      </span>
                      {profile.showStats !== false && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-grape/10 px-2.5 py-0.5 text-[0.7rem] font-bold text-grape">
                          <Star className="h-3 w-3" /> Level {profile.level || levelProgress(profile.xp || 0).level}
                        </span>
                      )}
                      {profile.equipped?.title && (
                        <span className="rounded-full bg-grape/10 px-2 py-0.5 text-[0.65rem] font-semibold text-grape">
                          {titleName(profile.equipped.title) || profile.equipped.title}
                        </span>
                      )}
                      {(profile.crowns || 0) > 0 && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-sunny/20 px-2 py-0.5 text-[0.65rem] font-semibold text-ink">
                          <Crown className="h-3 w-3" /> {profile.crowns}
                        </span>
                      )}
                    </div>
                    {profile.bio && <p className="mt-1 text-sm text-ink/65">{profile.bio}</p>}
                  </div>
                </div>

                {user && user.id !== profile.id && (
                  <div className="flex flex-col items-end gap-2">
                    {profile.isFollowedBy && !profile.isFriend && (
                      <span className="rounded-full bg-grape/10 px-2.5 py-0.5 text-[11px] font-medium text-grape">
                        Follows you
                      </span>
                    )}
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={toggleFollow}
                        disabled={followBusy}
                        className={`inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-semibold transition ${
                          profile.isFollowing
                            ? "border border-ink/20 bg-white text-ink hover:bg-red-50 hover:text-red-700 hover:border-red-200"
                            : "bg-ink text-paper hover:bg-ink/90"
                        }`}
                      >
                        {profile.isFriend ? (
                          <>
                            <UserCheck className="h-3.5 w-3.5" /> Friends
                          </>
                        ) : profile.isFollowing ? (
                          <>
                            <UserCheck className="h-3.5 w-3.5" /> Following
                          </>
                        ) : profile.isFollowedBy ? (
                          <>
                            <UserPlus className="h-3.5 w-3.5" /> Follow Back
                          </>
                        ) : (
                          <>
                            <UserPlus className="h-3.5 w-3.5" /> Follow
                          </>
                        )}
                      </button>
                      <ReportDialog
                        targetType="user"
                        targetId={profile.id}
                        trigger={
                          <button
                            type="button"
                            className="rounded-full border border-ink/15 p-2 text-ink/50 transition hover:border-berry/30 hover:text-berry"
                            aria-label="Report user"
                          >
                            <Flag className="h-3.5 w-3.5" />
                          </button>
                        }
                      />
                    </div>
                  </div>
                )}
              </div>

              {profile.canView === false ? (
                <div className="mt-6 flex items-center gap-2 rounded-xl bg-ink/[0.04] p-4 text-sm text-ink/65">
                  <Lock className="h-4 w-4" />
                  {profile.profileVisibility === "friends"
                    ? "This profile is visible to friends only. Follow each other to see it."
                    : "This profile is private."}
                </div>
              ) : (
                profile.showStats && (
                  <>
                    {(() => {
                      const progress = profile.levelProgress || levelProgress(profile.xp || 0);
                      return (
                        <div className="mt-6 rounded-2xl border border-grape/20 bg-gradient-to-r from-grape/10 via-sunny/10 to-berry/10 p-4">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <p className="flex items-center gap-2 text-sm font-bold text-ink">
                              <Sparkles className="h-4 w-4 text-grape" /> Level {progress.level}
                              <span className="text-xs font-medium text-ink/55">{progress.xp} XP</span>
                            </p>
                            <div className="flex flex-wrap items-center gap-1.5 text-xs font-semibold text-ink/70">
                              <span className="inline-flex items-center gap-1 rounded-full bg-white/75 px-2.5 py-1">
                                <Star className="h-3.5 w-3.5 text-grape" /> {progress.xp} XP
                              </span>
                              <span className="inline-flex items-center gap-1 rounded-full bg-white/75 px-2.5 py-1">
                                <Coins className="h-3.5 w-3.5 text-sunny" /> {profile.points ?? 0} Points
                              </span>
                              <span className="inline-flex items-center gap-1 rounded-full bg-white/75 px-2.5 py-1">
                                <Crown className="h-3.5 w-3.5 text-berry" /> {profile.crowns ?? 0} Crowns
                              </span>
                            </div>
                          </div>
                          <div className="mt-3 h-2.5 overflow-hidden rounded-full bg-white/80">
                            <div className="h-full rounded-full bg-grape transition-all" style={{ width: `${progress.percent}%` }} />
                          </div>
                          <p className="mt-1.5 text-[0.7rem] text-ink/55">
                            {progress.maxLevel ? "Max level reached." : `${progress.needed} XP to Level ${progress.level + 1}.`} Earn XP and Points by playing matches,
                            Score mode, Solo Endless and inviting friends.
                          </p>
                        </div>
                      );
                    })()}
                    <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
                      <div className="rounded-xl bg-ink/[0.03] p-4">
                        <div className="text-xs text-ink/50">Games played</div>
                        <div className="mt-1 text-xl font-bold text-ink">{profile.gamesCount ?? 0}</div>
                      </div>
                      <div className="rounded-xl bg-ink/[0.03] p-4">
                        <div className="text-xs text-ink/50">Rounds</div>
                        <div className="mt-1 text-xl font-bold text-ink">{profile.roundsCount ?? 0}</div>
                      </div>
                    </div>
                  </>
                )
              )}
            </div>

            {profile.canView !== false && profile.showDoodles && (
              <div>
                <h2 className="font-display text-lg font-semibold text-ink">Doodles</h2>
                {!profile.doodles?.length ? (
                  <p className="mt-2 text-sm text-ink/50">No public doodles yet.</p>
                ) : (
                  <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3">
                    {profile.doodles.map((doodle) => (
                      <DoodleTile
                        key={doodle.id}
                        doodle={doodle}
                        onDeleted={() =>
                          setProfile((prev) =>
                            prev
                              ? { ...prev, doodles: prev.doodles.filter((d) => d.id !== doodle.id) }
                              : prev
                          )
                        }
                      />
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
