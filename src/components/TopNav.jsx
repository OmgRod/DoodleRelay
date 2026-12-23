import { useEffect, useState, useRef } from "react";
import { Link } from "@tanstack/react-router";
import { Bell, Menu, Search, X, Users, ExternalLink } from "lucide-react";
import { useAuth } from "@/lib/AuthContext";
import UserAvatar from "@/components/account/UserAvatar";

export default function TopNav() {
  const [open, setOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [invites, setInvites] = useState([]);
  const notifRef = useRef(null);
  const { user, isLoadingAuth } = useAuth();

  const fetchInvites = async () => {
    if (!user) return;
    try {
      const token =
        window.localStorage.getItem("doodlerelay_session_token") || window.localStorage.getItem("token");
      const res = await fetch("/api/base44/auth/notifications", {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      const data = await res.json();
      if (res.ok && data.invites) {
        setInvites(data.invites);
      }
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    if (!user) return;
    fetchInvites();
    const interval = setInterval(fetchInvites, 15000);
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

  const dismissInvite = async (inviteId) => {
    try {
      const token =
        window.localStorage.getItem("doodlerelay_session_token") || window.localStorage.getItem("token");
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

  return (
    <header className="sticky top-0 z-40 border-b border-ink/10 bg-white/85 backdrop-blur">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
        <Link to="/" className="flex items-center gap-2.5" onClick={() => { setOpen(false); setNotifOpen(false); }}>
          <span className="grid h-8 w-8 place-items-center rounded-xl bg-ink">
            <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="#FFCE48" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
              <path d="M3 16c3-6 6 2 9-4s6 2 9-4" />
            </svg>
          </span>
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

          {user && (
            <div className="relative" ref={notifRef}>
              <button
                type="button"
                onClick={() => { setNotifOpen((v) => !v); if (!notifOpen) fetchInvites(); }}
                className="relative grid h-9 w-9 place-items-center rounded-full border border-ink/15 bg-white text-ink/70 transition hover:border-ink/35 hover:text-ink"
                aria-label="Notifications"
              >
                <Bell className="h-4 w-4" />
                {invites.length > 0 && (
                  <span className="absolute -top-1 -right-1 flex h-4 w-4 items-center justify-center rounded-full bg-red-500 text-[10px] font-bold text-white">
                    {invites.length}
                  </span>
                )}
              </button>

              {notifOpen && (
                <div className="absolute right-0 mt-2 w-80 rounded-2xl border border-ink/10 bg-white p-4 shadow-xl z-50">
                  <div className="flex items-center justify-between border-b border-ink/10 pb-3">
                    <h3 className="font-display text-sm font-bold text-ink">Notifications & Invites</h3>
                    <span className="rounded-full bg-ink/10 px-2 py-0.5 text-[10px] font-semibold text-ink/70">
                      {invites.length} pending
                    </span>
                  </div>

                  <div className="mt-3 max-h-72 overflow-y-auto space-y-2.5 pr-1">
                    {invites.length === 0 ? (
                      <p className="py-6 text-center text-xs text-ink/50">No new game invites or notifications.</p>
                    ) : (
                      invites.map((inv) => (
                        <div key={inv.id} className="flex items-start justify-between gap-3 rounded-xl border border-ink/10 bg-ink/[0.02] p-3 text-xs">
                          <div className="flex items-start gap-2.5">
                            <UserAvatar profileImage={inv.fromProfileImage} name={inv.fromName} size={8} className="h-8 w-8 shrink-0 mt-0.5" />
                            <div>
                              <p className="font-medium text-ink">
                                <span className="font-bold">{inv.fromName}</span> invited you to play!
                              </p>
                              <p className="mt-0.5 text-ink/50">Room: <span className="font-mono font-bold text-ink">{inv.roomCode}</span></p>
                            </div>
                          </div>
                          <div className="flex flex-col items-end gap-1 shrink-0">
                            <Link
                              to="/room/$code"
                              params={{ code: inv.roomCode }}
                              onClick={() => setNotifOpen(false)}
                              className="rounded-lg bg-ink px-2.5 py-1 font-semibold text-paper transition hover:bg-ink/90"
                            >
                              Join
                            </Link>
                            <button
                              type="button"
                              onClick={() => dismissInvite(inv.id)}
                              className="text-[10px] text-ink/40 hover:text-red-600"
                            >
                              Dismiss
                            </button>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>
          )}

          {user ? (
            <Link
              to="/account"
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
              onClick={() => { setNotifOpen((v) => !v); if (!notifOpen) fetchInvites(); }}
              className="relative grid h-9 w-9 place-items-center rounded-xl border border-ink/15 text-ink"
              aria-label="Notifications"
            >
              <Bell className="h-4 w-4" />
              {invites.length > 0 && (
                <span className="absolute -top-1 -right-1 flex h-4 w-4 items-center justify-center rounded-full bg-red-500 text-[10px] font-bold text-white">
                  {invites.length}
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
            <h3 className="font-display text-sm font-bold text-ink">Notifications & Invites ({invites.length})</h3>
            <button type="button" onClick={() => setNotifOpen(false)} className="text-xs text-ink/50">Close</button>
          </div>
          <div className="max-h-60 overflow-y-auto space-y-2 py-1">
            {invites.length === 0 ? (
              <p className="py-4 text-center text-xs text-ink/50">No pending invites.</p>
            ) : (
              invites.map((inv) => (
                <div key={inv.id} className="flex items-center justify-between gap-2 rounded-xl border border-ink/10 bg-ink/[0.02] p-2.5 text-xs">
                  <div className="flex items-center gap-2">
                    <UserAvatar profileImage={inv.fromProfileImage} name={inv.fromName} size={7} className="h-7 w-7 shrink-0" />
                    <div>
                      <p className="font-medium text-ink"><span className="font-bold">{inv.fromName}</span> invited you ({inv.roomCode})</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <Link
                      to="/room/$code"
                      params={{ code: inv.roomCode }}
                      onClick={() => setNotifOpen(false)}
                      className="rounded-lg bg-ink px-2.5 py-1 font-semibold text-paper"
                    >
                      Join
                    </Link>
                    <button type="button" onClick={() => dismissInvite(inv.id)} className="text-ink/40 hover:text-red-600 text-[10px]">
                      Dismiss
                    </button>
                  </div>
                </div>
              ))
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
            {user ? (
              <div onClick={() => setOpen(false)}>
                <Link
                  to="/account"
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
