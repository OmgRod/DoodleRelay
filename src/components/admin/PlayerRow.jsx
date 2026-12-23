import { useEffect, useState } from "react";
import { useRouter } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { Crown, Lock, ShieldCheck, Trash2, Ban } from "lucide-react";
import { setUserPermission, setUserRole, deleteUser } from "@/lib/server-fns";
import { PERMISSIONS } from "@/lib/permissions";
import UserAvatar from "@/components/account/UserAvatar";

const ROLES = [
  { value: "user", label: "Member" },
  { value: "admin", label: "Admin" },
  { value: "banned", label: "Banned" },
];

export default function PlayerRow({ player, me, canManage, busyId }) {
  const router = useRouter();
  const [perms, setPerms] = useState(player.permissions || []);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const isSelf = player.id === me?.id;
  const locked = isSelf && !me?.isOwner;
  const isAdminPlayer = player.role === "admin";
  const isBanned = player.role === "banned";
  const save = useServerFn(setUserPermission);
  const setRole = useServerFn(setUserRole);
  const removeUser = useServerFn(deleteUser);

  useEffect(() => {
    setPerms(player.permissions || []);
  }, [player.permissions]);

  const toggle = async (permission) => {
    const enabled = !perms.includes(permission);
    setBusy(permission);
    setError("");
    const result = await save({ data: { userId: player.id, permission, enabled } }).catch(() => null);
    if (result?.ok) {
      setPerms(result.permissions);
      await router.invalidate();
    } else {
      setError(result?.message || "That didn't save. Try again.");
    }
    setBusy("");
  };

  const onRole = async (role) => {
    setBusy(player.id);
    setError("");
    const result = await setRole({ data: { userId: player.id, role } }).catch(() => null);
    setBusy("");
    if (result?.ok) {
      await router.invalidate();
    } else {
      setError(result?.message || "That didn't save. Try again.");
    }
  };

  const onDelete = async () => {
    if (!window.confirm("Delete this player and all of their doodles? This can't be undone.")) return;
    setBusy(player.id);
    const result = await removeUser({ data: { userId: player.id } }).catch(() => null);
    setBusy("");
    if (result?.ok) {
      await router.invalidate();
    } else {
      setError(result?.message || "Couldn't delete that player.");
    }
  };

  const rowBusy = busy === player.id || busyId === player.id;

  return (
    <div className="rounded-2xl border border-ink/10 bg-white p-4">
      <div className="flex flex-wrap items-center gap-3">
        <UserAvatar
          profileImage={player.profileImage}
          name={player.name || player.email || "?"}
          size={9}
          className="h-9 w-9 shrink-0"
        />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold text-ink">
            {player.name || "Unnamed player"}
            {isSelf && (
              <span className="ml-2 rounded-full bg-ink/5 px-2 py-0.5 text-[0.6rem] font-semibold uppercase tracking-wide text-ink/45">
                you
              </span>
            )}
          </p>
          <p className="truncate text-xs text-ink/45">{player.email}</p>
        </div>
        {isAdminPlayer && (
          <span className="inline-flex items-center gap-1 rounded-full bg-sunny/25 px-2.5 py-1 text-[0.6rem] font-bold uppercase tracking-wide text-ink">
            <Crown className="h-3 w-3" /> admin
          </span>
        )}
        {isBanned && (
          <span className="inline-flex items-center gap-1 rounded-full bg-berry/10 px-2.5 py-1 text-[0.6rem] font-bold uppercase tracking-wide text-berry">
            <Ban className="h-3 w-3" /> banned
          </span>
        )}
      </div>

      {canManage ? (
        <>
          <div className="mt-3 flex flex-wrap gap-1.5">
            {ROLES.map((role) => {
              const active = player.role === role.value;
              return (
                <button
                  key={role.value}
                  type="button"
                  onClick={() => onRole(role.value)}
                  disabled={locked || rowBusy}
                  title={active ? `Already ${role.label}` : `Set to ${role.label}`}
                  className={`rounded-full px-3 py-1.5 text-xs font-semibold transition border ${
                    active ? "bg-ink text-paper border-ink" : "bg-ink/5 text-ink/55 border-transparent hover:bg-ink/10"
                  } disabled:cursor-not-allowed disabled:opacity-50`}
                >
                  {role.label}
                </button>
              );
            })}
            <button
              type="button"
              onClick={onDelete}
              disabled={locked || rowBusy}
              title="Delete this player and all their doodles"
              className="inline-flex items-center justify-center gap-1 rounded-full px-3 py-1.5 text-xs font-semibold border border-berry/50 text-berry hover:bg-berry hover:text-white disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Trash2 className="h-3 w-3 shrink-0" /> Delete
            </button>
          </div>
          {!isAdminPlayer && !isBanned && (
            <div className="mt-3 flex flex-wrap gap-1.5">
              {PERMISSIONS.map((permission) => {
                const on = perms.includes(permission.id);
                return (
                  <button
                    key={permission.id}
                    type="button"
                    onClick={() => toggle(permission.id)}
                    disabled={!canManage || locked || busy === permission.id}
                    title={permission.hint}
                    className={`rounded-full px-3 py-1.5 text-xs font-semibold transition ${
                      on ? "bg-ink text-paper" : "bg-ink/5 text-ink/55 hover:bg-ink/10"
                    } disabled:cursor-not-allowed disabled:opacity-50`}
                  >
                    {permission.label}
                  </button>
                );
              })}
            </div>
          )}
        </>
      ) : (
        <p className="mt-3 inline-flex items-center gap-1.5 text-xs font-medium text-ink/50">
          {isAdminPlayer ? (
            <>
              <ShieldCheck className="h-3.5 w-3.5" /> Full access to everything
            </>
          ) : (
            "No permission controls."
          )}
        </p>
      )}

      {locked && (
        <p className="mt-2 inline-flex items-center gap-1.5 text-[0.7rem] text-ink/45">
          <Lock className="h-3 w-3" /> Your own role is locked.
        </p>
      )}
      {error && <p className="mt-2 text-[0.7rem] font-medium text-berry">{error}</p>}
    </div>
  );
}
