import { useState } from "react";
import { Crown, Lock, ShieldCheck } from "lucide-react";
import { PERMISSIONS } from "@/lib/permissions";
import { toneFor } from "@/lib/relay/tones";

export default function PlayerRow({ player, me, canManage, index, onToggle }) {
  const [perms, setPerms] = useState(player.permissions || []);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const isSelf = player.id === me?.id;
  const locked = isSelf && !me?.isOwner;
  const isAdminPlayer = player.role === "admin";

  const toggle = async (permission) => {
    const enabled = !perms.includes(permission);
    setBusy(permission);
    setError("");
    const result = await onToggle(player.id, permission, enabled);
    if (result?.ok) setPerms(result.permissions);
    else setError(result?.message || "That didn't save. Try again.");
    setBusy("");
  };

  return (
    <div className="rounded-2xl border border-ink/10 bg-white p-4">
      <div className="flex flex-wrap items-center gap-3">
        <span
          className={`grid h-9 w-9 shrink-0 place-items-center rounded-full text-xs font-semibold text-white ${
            toneFor(index)
          }`}
        >
          {(player.name || player.email || "?").slice(0, 1).toUpperCase()}
        </span>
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
      </div>

      {isAdminPlayer ? (
        <p className="mt-3 inline-flex items-center gap-1.5 text-xs font-medium text-ink/50">
          <ShieldCheck className="h-3.5 w-3.5" /> Full access to everything
        </p>
      ) : (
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

      {locked && (
        <p className="mt-2 inline-flex items-center gap-1.5 text-[0.7rem] text-ink/45">
          <Lock className="h-3 w-3" /> Your own permissions are locked.
        </p>
      )}
      {error && <p className="mt-2 text-[0.7rem] font-medium text-berry">{error}</p>}
    </div>
  );
}