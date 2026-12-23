import { useCallback, useEffect, useRef, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { Heart, Search } from "lucide-react";
import TopNav from "@/components/TopNav";
import UserAvatar from "@/components/account/UserAvatar";
import { useAuth } from "@/lib/AuthContext";
import StrokeBoard from "@/components/game/StrokeBoard";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";

const PAGE_SIZE = 30;

export const Route = createFileRoute("/explore")({
  ssr: false,
  head: () => ({ meta: [{ title: "Explore Doodles - Doodle Relay" }] }),
  component: ExplorePage,
});

function DoodleSkeletonGrid() {
  return (
    <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-3">
      {Array.from({ length: 6 }, (_, i) => (
        <div key={i} className="rounded-2xl border border-ink/10 bg-white p-3">
          <Skeleton className="aspect-[4/3] w-full rounded-xl" />
          <div className="mt-2.5 flex items-center justify-between gap-2">
            <div className="space-y-1.5 flex-1">
              <Skeleton className="h-3.5 w-3/4" />
              <Skeleton className="h-3 w-1/2" />
            </div>
            <Skeleton className="h-6 w-12 rounded-full" />
          </div>
        </div>
      ))}
    </div>
  );
}

function ExplorePage() {
  const { user } = useAuth();
  const [tab, setTab] = useState("doodles");
  const [query, setQuery] = useState("");
  const [userQuery, setUserQuery] = useState("");
  const [users, setUsers] = useState([]);
  const [usersLoading, setUsersLoading] = useState(false);
  const [doodles, setDoodles] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const sentinelRef = useRef(null);
  const lastLoadRef = useRef(0);
  const rapidCountRef = useRef(0);

  const fetchBatch = useCallback(async (q, offset, append) => {
    if (append) setLoadingMore(true);
    else setLoading(true);

    const token =
      typeof window !== "undefined"
        ? window.localStorage.getItem("doodlerelay_session_token") || window.localStorage.getItem("token")
        : null;

    try {
      const res = await fetch(
        `/api/base44/auth/explore-doodles?q=${encodeURIComponent(q)}&offset=${offset}&limit=${PAGE_SIZE}`,
        { headers: token ? { Authorization: `Bearer ${token}` } : {} },
      );
      const data = await res.json();
      setDoodles((prev) => (append ? [...prev, ...(data.doodles || [])] : data.doodles || []));
      setHasMore(!!data.hasMore);
    } catch {
      /* ignore */
    } finally {
      setLoading(false);
      setLoadingMore(false);
    }
  }, []);

  useEffect(() => {
    rapidCountRef.current = 0;
    fetchBatch("", 0, false);
  }, [fetchBatch]);

  useEffect(() => {
    if (tab !== "users") return undefined;
    const q = userQuery.trim();
    if (!q) {
      setUsers([]);
      setUsersLoading(false);
      return undefined;
    }
    let alive = true;
    setUsersLoading(true);
    const timerId = setTimeout(async () => {
      try {
        const res = await fetch(`/api/base44/auth/search-users?q=${encodeURIComponent(q)}`);
        const data = await res.json();
        if (alive) setUsers(data.users || []);
      } catch {
        if (alive) setUsers([]);
      } finally {
        if (alive) setUsersLoading(false);
      }
    }, 250);
    return () => {
      alive = false;
      clearTimeout(timerId);
    };
  }, [tab, userQuery]);

  useEffect(() => {
    if (!hasMore || loading || loadingMore) return undefined;
    const el = sentinelRef.current;
    if (!el) return undefined;

    let timerId;
    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries[0]?.isIntersecting) return;
        const now = Date.now();
        const elapsed = now - lastLoadRef.current;
        rapidCountRef.current = elapsed < 2500 ? rapidCountRef.current + 1 : 0;
        lastLoadRef.current = now;
        const delay = Math.min(1500, rapidCountRef.current * 400);
        timerId = setTimeout(() => {
          fetchBatch(query, doodles.length, true);
        }, delay);
      },
      { rootMargin: "200px" },
    );

    observer.observe(el);
    return () => {
      observer.disconnect();
      if (timerId) clearTimeout(timerId);
    };
  }, [hasMore, loading, loadingMore, query, doodles.length, fetchBatch]);

  const toggleLike = async (doodleId) => {
    if (!user) return;
    const token =
      window.localStorage.getItem("doodlerelay_session_token") || window.localStorage.getItem("token");
    const res = await fetch("/api/base44/auth/like-doodle", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({ doodleId }),
    });
    if (res.ok) {
      const data = await res.json();
      setDoodles((prev) =>
        prev.map((d) => (d.id === doodleId ? { ...d, liked: data.liked, likeCount: data.count } : d)),
      );
    }
  };

  return (
    <div className="min-h-screen bg-background">
      <TopNav />
      <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="font-display text-2xl font-bold text-ink">Explore Doodles</h1>
            <p className="text-sm text-ink/55">Search drawings by prompt or player, like them, and watch replays.</p>
          </div>
          <div className="flex w-full flex-col items-stretch gap-2 sm:w-auto sm:flex-row sm:items-center">
            <div className="inline-flex shrink-0 rounded-full border border-ink/15 bg-white p-1">
              <button
                type="button"
                onClick={() => setTab("doodles")}
                className={`rounded-full px-3 py-1 text-xs font-semibold transition ${
                  tab === "doodles" ? "bg-ink text-paper" : "text-ink/60 hover:text-ink"
                }`}
              >
                Doodles
              </button>
              <button
                type="button"
                onClick={() => setTab("users")}
                className={`rounded-full px-3 py-1 text-xs font-semibold transition ${
                  tab === "users" ? "bg-ink text-paper" : "text-ink/60 hover:text-ink"
                }`}
              >
                Players
              </button>
            </div>
            {tab === "doodles" ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  rapidCountRef.current = 0;
                  fetchBatch(query, 0, false);
                }}
                className="relative w-full sm:w-72"
              >
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink/40" />
                <Input
                  value={query}
                  onChange={(e) => {
                    setQuery(e.target.value);
                    rapidCountRef.current = 0;
                    fetchBatch(e.target.value, 0, false);
                  }}
                  placeholder="Search prompts or players…"
                  className="pl-9"
                />
              </form>
            ) : (
              <div className="relative w-full sm:w-72">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink/40" />
                <Input
                  value={userQuery}
                  onChange={(e) => setUserQuery(e.target.value)}
                  placeholder="Search players by name…"
                  className="pl-9"
                />
              </div>
            )}
          </div>
        </div>

        {tab === "users" ? (
          !userQuery.trim() ? (
            <p className="mt-8 text-sm text-ink/55">Type a player&apos;s name to find them.</p>
          ) : usersLoading ? (
            <DoodleSkeletonGrid />
          ) : users.length === 0 ? (
            <p className="mt-8 text-sm text-ink/55">No players found.</p>
          ) : (
            <div className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-2">
              {users.map((u) => (
                <Link
                  key={u.id}
                  to="/u/$id"
                  params={{ id: u.id }}
                  className="flex items-center justify-between gap-3 rounded-2xl border border-ink/10 bg-white p-4 transition hover:border-ink/30"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <div className="relative shrink-0">
                      <UserAvatar profileImage={u.profileImage} name={u.full_name} size={10} className="h-10 w-10" />
                      <span
                        className={`absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full border-2 border-white ${
                          u.isOnline ? "bg-emerald-500" : "bg-ink/20"
                        }`}
                      />
                    </div>
                    <div className="min-w-0">
                      <div className="truncate text-sm font-semibold text-ink">{u.full_name}</div>
                      <div className="text-xs text-ink/50">{u.isOnline ? "Online" : "Offline"}</div>
                    </div>
                  </div>
                  <span className="shrink-0 rounded-full bg-ink/5 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-ink/50">
                    {u.profileVisibility === "private"
                      ? "Private"
                      : u.profileVisibility === "friends"
                        ? "Friends only"
                        : "Public"}
                  </span>
                </Link>
              ))}
            </div>
          )
        ) : loading ? (
          <DoodleSkeletonGrid />
        ) : doodles.length === 0 ? (
          <p className="mt-8 text-sm text-ink/55">No doodles found.</p>
        ) : (
          <>
            <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-3">
              {doodles.map((d) => (
                <div key={d.id} className="rounded-2xl border border-ink/10 bg-white p-3">
                  <Link to="/doodle/$id" params={{ id: d.id }} className="block">
                    <div
                      className="relative aspect-[4/3] overflow-hidden rounded-xl border border-ink/10"
                      style={{ backgroundColor: "#ffffff" }}
                    >
                      <StrokeBoard strokes={d.strokes || []} ar={d.ar || 4 / 3} />
                    </div>
                  </Link>
                  <div className="mt-2.5 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <Link
                        to="/doodle/$id"
                        params={{ id: d.id }}
                        className="block truncate text-xs font-semibold text-ink hover:underline"
                      >
                        “{d.prompt}”
                      </Link>
                      {d.created_by_id ? (
                        <Link
                          to="/u/$id"
                          params={{ id: d.created_by_id }}
                          className="block truncate text-xs text-ink/55 hover:underline"
                        >
                          by {d.player_name || "Player"}
                        </Link>
                      ) : (
                        <p className="truncate text-xs text-ink/55">by {d.player_name || "Player"}</p>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => toggleLike(d.id)}
                      disabled={!user}
                      className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-semibold transition ${
                        d.liked
                          ? "border-berry/30 bg-berry/10 text-berry"
                          : "border-ink/15 text-ink/60 hover:border-ink/35 hover:text-ink"
                      }`}
                    >
                      <Heart className={`h-3 w-3 ${d.liked ? "fill-current" : ""}`} />
                      {d.likeCount || 0}
                    </button>
                  </div>
                </div>
              ))}
            </div>

            {loadingMore && <DoodleSkeletonGrid />}
            {hasMore && <div ref={sentinelRef} className="h-8" />}
          </>
        )}
      </div>
    </div>
  );
}
