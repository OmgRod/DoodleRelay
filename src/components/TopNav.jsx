import { useEffect, useState, useRef } from "react";
import { Link } from "@tanstack/react-router";
import { Bell, Menu, Search, X, ShoppingBag, Gamepad2, Star } from "lucide-react";
import { useAuth } from "@/lib/AuthContext";
import UserAvatar from "@/components/account/UserAvatar";

function getToken() {
  return window.localStorage.getItem("doodlerelay_session_token") || window.localStorage.getItem("token");
}

function timeAgo(iso) {
  const seconds = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
  if (seconds < 60) return "just now";
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  return `${Math.floor(hours / 24)}d ago`;
}

function notifText(n) {
  if (n.type === "friend") {
    return (
      <>
        You and <span className="font-bold">{n.actorName}</span> are now friends!
      </>
    );
  }
  if (n.type === "like") {
    return (
      <>
        <span className="font-bold">{n.actorName}</span> liked your doodle!
      </>
    );
  }
  return (
    <>
      <span className="font-bold">{n.actorName}</span> started following you!
    </>
  );
}

function NotifLink({ n, onNavigate, children }) {
  if (n.type === "like" && n.refId) {
    return (
      <Link to="/doodle/$id" params={{ id: n.refId }} onClick={onNavigate} className="mt-0.5 text-ink/50 hover:text-ink hover:underline">
        {children}
      </Link>
    );
  }
  return (
    <Link to="/u/$id" params={{ id: n.actorId }} onClick={onNavigate} className="mt-0.5 text-ink/50 hover:text-ink hover:underline">
      {children}
    </Link>
  );
}

export default function TopNav() {
  const [open, setOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [invites, setInvites] = useState([]);
  const [notifs, setNotifs] = useState([]);
  const [unread, setUnread] = useState(0);
  const notifRef = useRef(null);
  const { user, isLoadingAuth } = useAuth();

  const fetchNotifications = async (markRead = false) => {
    if (!user) return;
    try {
      const token = getToken();
      const res = await fetch("/api/base44/auth/notifications", {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      const data = await res.json();
      if (!res.ok) return;
      setInvites(data.invites || []);
      setNotifs(data.notifications || []);
      if (markRead && (data.unread || 0) > 0) {
        await fetch("/api/base44/auth/notifications-read", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
          body: "{}",
        });
        setUnread(0);
        setNotifs((prev) => prev.map((n) => ({ ...n, read: true })));
      } else {
        setUnread(data.unread || 0);
      }
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    if (!user) return;
    fetchNotifications(false);
    const interval = setInterval(() => fetchNotifications(false), 15000);
    return () => clearInterval(interval);
  }, [user]);

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (notifRef.current && !notifRef.current.contains(e.target)) {
        setNotifOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const toggleNotif = () => {
    const next = !notifOpen;
    setNotifOpen(next);
    if (next) fetchNotifications(true);
  };

  const dismissInvite = async (inviteId) => {
    try {
      const token = getToken();
      await fetch("/api/base44/auth/invite-dismiss", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ inviteId }),
      });
      setInvites((prev) => prev.filter((inv) => inv.id !== inviteId));
    } catch {
      // ignore
    }
  };

  const dismissNotif = async (notificationId) => {
    try {
      const token = getToken();
      await fetch("/api/base44/auth/notification-dismiss", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ notificationId }),
      });
      setNotifs((prev) => prev.filter((n) => n.id !== notificationId));
    } catch {
      // ignore
    }
  };

  const badgeCount = invites.length + unread;
  const badgeLabel = badgeCount > 99 ? "99+" : String(badgeCount);
  const items = [
    ...invites.map((inv) => ({ kind: "invite", id: inv.id, at: new Date(inv.created_at || 0).getTime(), data: inv })),
    ...notifs.map((n) => ({ kind: "notif", id: n.id, at: new Date(n.created_at || 0).getTime(), data: n })),
  ].sort((a, b) => b.at - a.at);

  return (
    <header className="sticky top-0 z-40 border-b border-ink/10 bg-white/85 backdrop-blur">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
        <Link to="/" className="flex items-center gap-2.5" onClick={() => { setOpen(false); setNotifOpen(false); }}>
          <img src="/favicon.png" alt="Doodle Relay" className="h-8 w-8 rounded-lg object-cover" />
          <span className="font-display text-base font-bold text-ink">Doodle Relay</span>
        </Link>

        <nav className="hidden items-center gap-4 sm:flex">
          <Link
            to="/explore"
            onClick={() => { setOpen(false); setNotifOpen(false); }}
            className="inline-flex items-center gap-2 rounded-full border border-ink/15 bg-white px-3 py-1.5 text-xs font-semibold text-ink/70 transition hover:border-ink/35 hover:text-ink"
          >
            <Search className="h-3.5 w-3.5" /> Explore
          </Link>
          <Link
            to="/solo"
            onClick={() => { setOpen(false); setNotifOpen(false); }}
            className="inline-flex items-center gap-2 rounded-full border border-ink/15 bg-white px-3 py-1.5 text-xs font-semibold text-ink/70 transition hover:border-ink/35 hover:text-ink"
          >
            <Gamepad2 className="h-3.5 w-3.5" /> Solo
          </Link>
          <Link
            to="/shop"
            onClick={() => { setOpen(false); setNotifOpen(false); }}
            className="inline-flex items-center gap-2 rounded-full border border-ink/15 bg-white px-3 py-1.5 text-xs font-semibold text-ink/70 transition hover:border-ink/35 hover:text-ink"
          >
            <ShoppingBag className="h-3.5 w-3.5" /> Shop
          </Link>

          {user && (
            <Link
              to="/shop"
              onClick={() => { setOpen(false); setNotifOpen(false); }}
              title={`Level ${user.level || 1} · ${user.points || 0} Points`}
              className="inline-flex items-center gap-1 rounded-full bg-sunny/20 px-2.5 py-1.5 text-xs font-bold text-ink"
            >
              <Star className="h-3.5 w-3.5 text-grape" /> Lv {user.level || 1}
              <span className="font-medium text-ink/60">· {user.points || 0} pts</span>
            </Link>
          )}

          {user && (
            <div className="relative" ref={notifRef}>
              <button
                type="button"
                onClick={toggleNotif}
                className="relative grid h-9 w-9 place-items-center rounded-full border border-ink/15 bg-white text-ink/70 transition hover:border-ink/35 hover:text-ink"
                aria-label="Notifications"
              >
                <Bell className="h-4 w-4" />
                {badgeCount > 0 && (
                  <span className="absolute -top-1 -right-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-500 px-1 text-[10px] font-bold text-white">
                    {badgeLabel}
                  </span>
                )}
              </button>

              {notifOpen && (
                <div className="absolute right-0 mt-2 w-80 rounded-2xl border border-ink/10 bg-white p-4 shadow-xl z-50">
                  <div className="flex items-center justify-between border-b border-ink/10 pb-3">
                    <h3 className="font-display text-sm font-bold text-ink">Notifications</h3>
                    <span className="rounded-full bg-ink/10 px-2 py-0.5 text-[10px] font-semibold text-ink/70">
                      {items.length} recent
                    </span>
                  </div>

                  <div className="mt-3 max-h-72 overflow-y-auto space-y-2.5 pr-1">
                    {items.length === 0 ? (
                      <p className="py-6 text-center text-xs text-ink/50">No notifications yet.</p>
                    ) : (
                      items.map((item) =>
                        item.kind === "invite" ? (
                          <div key={`invite-${item.id}`} className="flex items-start justify-between gap-3 rounded-xl border border-ink/10 bg-ink/[0.02] p-3 text-xs">
                            <div className="flex items-start gap-2.5">
                              <UserAvatar profileImage={item.data.fromProfileImage} name={item.data.fromName} size={8} className="h-8 w-8 shrink-0 mt-0.5" />
                              <div>
                                <p className="font-medium text-ink">
                                  <span className="font-bold">{item.data.fromName}</span> invited you to play!
                                </p>
                                <p className="mt-0.5 text-ink/50">
                                  Room: <span className="font-mono font-bold text-ink">{item.data.roomCode}</span>
                                  {item.data.created_at ? ` · ${timeAgo(item.data.created_at)}` : ""}
                                </p>
                              </div>
                            </div>
                            <div className="flex flex-col items-end gap-1 shrink-0">
                              <Link
                                to="/room/$code"
                                params={{ code: item.data.roomCode }}
                                onClick={() => setNotifOpen(false)}
                                className="rounded-lg bg-ink px-2.5 py-1 font-semibold text-paper transition hover:bg-ink/90"
                              >
                                Join
                              </Link>
                              <button
                                type="button"
                                onClick={() => dismissInvite(item.data.id)}
                                className="text-[10px] text-ink/40 hover:text-red-600"
                              >
                                Dismiss
                              </button>
                            </div>
                          </div>
                        ) : (
                          <div
                            key={`notif-${item.id}`}
                            className={`flex items-start justify-between gap-3 rounded-xl border p-3 text-xs ${
                              item.data.read ? "border-ink/10 bg-ink/[0.02]" : "border-grape/30 bg-grape/[0.06]"
                            }`}
                          >
                            <div className="flex items-start gap-2.5">
                              <UserAvatar profileImage={item.data.actorProfileImage} name={item.data.actorName} size={8} className="h-8 w-8 shrink-0 mt-0.5" />
                              <div>
                                <p className="font-medium text-ink">{notifText(item.data)}</p>
                                <NotifLink n={item.data} onNavigate={() => setNotifOpen(false)}>
                                  {timeAgo(item.data.created_at)}
                                </NotifLink>
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => dismissNotif(item.data.id)}
                              className="text-[10px] text-ink/40 hover:text-red-600 shrink-0"
                            >
                              Dismiss
                            </button>
                          </div>
                        ),
                      )
                    )}
                  </div>
                </div>
              )}
            </div>
          )}

          {user ? (
            <Link
              to="/account/settings"
              onClick={() => { setOpen(false); setNotifOpen(false); }}
              className={`grid place-items-center rounded-full shrink-0 transition ${user?.profileImage ? "border border-ink/15 bg-white" : "bg-grape text-white"}`}
              aria-label="Your account"
            >
              <UserAvatar profileImage={user?.profileImage} name={user?.full_name || user?.email} size={7} className="h-9 w-9" />
            </Link>
          ) : !isLoadingAuth ? (
            <Link
              to="/login"
              onClick={() => { setOpen(false); setNotifOpen(false); }}
              className="rounded-full bg-ink px-4 py-2 text-xs font-semibold text-paper transition hover:bg-ink/90"
            >
              Sign in
            </Link>
          ) : null}
        </nav>

        <div className="flex items-center gap-2 sm:hidden">
          {user && (
            <button
              type="button"
              onClick={toggleNotif}
              className="relative grid h-9 w-9 place-items-center rounded-xl border border-ink/15 text-ink"
              aria-label="Notifications"
            >
              <Bell className="h-4 w-4" />
              {badgeCount > 0 && (
                <span className="absolute -top-1 -right-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-500 px-1 text-[10px] font-bold text-white">
                  {badgeLabel}
                </span>
              )}
            </button>
          )}
          <button
            type="button"
            onClick={() => setOpen((v) => !v)}
            aria-label="Toggle navigation menu"
            className="grid h-9 w-9 place-items-center rounded-xl border border-ink/15 text-ink"
          >
            {open ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {notifOpen && (
        <div className="border-t border-ink/10 bg-white px-4 py-3 sm:hidden shadow-lg">
          <div className="flex items-center justify-between pb-2">
            <h3 className="font-display text-sm font-bold text-ink">Notifications ({items.length})</h3>
            <button type="button" onClick={() => setNotifOpen(false)} className="text-xs text-ink/50">Close</button>
          </div>
          <div className="max-h-60 overflow-y-auto space-y-2 py-1">
            {items.length === 0 ? (
              <p className="py-4 text-center text-xs text-ink/50">No notifications yet.</p>
            ) : (
              items.map((item) =>
                item.kind === "invite" ? (
                  <div key={`invite-${item.id}`} className="flex items-center justify-between gap-2 rounded-xl border border-ink/10 bg-ink/[0.02] p-2.5 text-xs">
                    <div className="flex items-center gap-2">
                      <UserAvatar profileImage={item.data.fromProfileImage} name={item.data.fromName} size={7} className="h-7 w-7 shrink-0" />
                      <div>
                        <p className="font-medium text-ink"><span className="font-bold">{item.data.fromName}</span> invited you ({item.data.roomCode})</p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <Link
                        to="/room/$code"
                        params={{ code: item.data.roomCode }}
                        onClick={() => setNotifOpen(false)}
                        className="rounded-lg bg-ink px-2.5 py-1 font-semibold text-paper"
                      >
                        Join
                      </Link>
                      <button type="button" onClick={() => dismissInvite(item.data.id)} className="text-ink/40 hover:text-red-600 text-[10px]">
                        Dismiss
                      </button>
                    </div>
                  </div>
                ) : (
                  <div
                    key={`notif-${item.id}`}
                    className={`flex items-center justify-between gap-2 rounded-xl border p-2.5 text-xs ${
                      item.data.read ? "border-ink/10 bg-ink/[0.02]" : "border-grape/30 bg-grape/[0.06]"
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      <UserAvatar profileImage={item.data.actorProfileImage} name={item.data.actorName} size={7} className="h-7 w-7 shrink-0" />
                      <div>
                        <p className="font-medium text-ink">{notifText(item.data)}</p>
                        <NotifLink n={item.data} onNavigate={() => setNotifOpen(false)}>
                          {timeAgo(item.data.created_at)}
                        </NotifLink>
                      </div>
                    </div>
                    <button type="button" onClick={() => dismissNotif(item.data.id)} className="text-ink/40 hover:text-red-600 text-[10px]">
                      Dismiss
                    </button>
                  </div>
                ),
              )
            )}
          </div>
        </div>
      )}

      {open && (
        <div className="border-t border-ink/10 bg-white px-4 py-3 sm:hidden">
          <div className="flex flex-col gap-3">
            <Link
              to="/explore"
              onClick={() => setOpen(false)}
              className="inline-flex items-center gap-2 text-sm font-medium text-ink/80"
            >
              Explore Doodles
            </Link>
            <Link
              to="/solo"
              onClick={() => setOpen(false)}
              className="inline-flex items-center gap-2 text-sm font-medium text-ink/80"
            >
              Solo Endless
            </Link>
            <Link
              to="/shop"
              onClick={() => setOpen(false)}
              className="inline-flex items-center gap-2 text-sm font-medium text-ink/80"
            >
              Points Shop{user ? ` · Level ${user.level || 1} · ${user.points || 0} pts` : ""}
            </Link>
            {user ? (
              <div onClick={() => setOpen(false)}>
                <Link
                  to="/account/settings"
                  className={`inline-flex items-center gap-2 rounded-full border border-ink/15 bg-white px-3 py-1.5 text-xs font-semibold text-ink/70 transition hover:border-ink/35 hover:text-ink`}
                >
                  <UserAvatar profileImage={user?.profileImage} name={user?.full_name || user?.email} size={5} className="h-5 w-5" />
                  Your account
                </Link>
              </div>
            ) : !isLoadingAuth ? (
              <div onClick={() => setOpen(false)}>
                <Link
                  to="/login"
                  className="inline-flex items-center rounded-full bg-ink px-3 py-1.5 text-xs font-semibold text-paper transition hover:bg-ink/90"
                >
                  Sign in
                </Link>
              </div>
            ) : null}
          </div>
        </div>
      )}
    </header>
  );
}
