import { Crown, Users } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import UserAvatar from "@/components/account/UserAvatar";
import { TONES } from "@/lib/relay/tones";

export default function HostPlayersDialog({ open, onOpenChange, seats, send, you }) {
  const safeSeats = Array.isArray(seats) ? seats : [];
  const mySeat = you?.seat;

  const kick = (seat) => {
    if (seat.seat === mySeat) return;
    if (typeof window !== "undefined") {
      const ok = window.confirm(`Kick ${seat.name || "this player"} from the room?`);
      if (!ok) return;
    }
    send({ type: "kick", seat: seat.seat });
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Users className="h-4 w-4" /> Players
          </DialogTitle>
          <DialogDescription>
            Remove a player at any time. The game keeps going with the players who remain.
          </DialogDescription>
        </DialogHeader>

        <div className="max-h-80 space-y-1.5 overflow-y-auto pr-1">
          {safeSeats.map((seat, i) => {
            const isMe = seat.seat === mySeat;
            return (
              <div
                key={seat.seat}
                className="flex items-center gap-3 rounded-xl border border-ink/10 px-2.5 py-2"
              >
                <UserAvatar
                  profileImage={seat.profileImage}
                  name={seat.name}
                  size={7}
                  className={
                    seat.profileImage
                      ? "h-7 w-7 border border-ink/15 bg-white"
                      : `${TONES[i % TONES.length]} h-7 w-7`
                  }
                />
                <span className="min-w-0 flex-1 truncate text-sm font-medium text-ink">
                  {seat.name || "Joining…"}
                  {isMe && (
                    <span className="ml-2 rounded-full bg-ink/5 px-2 py-0.5 text-[0.6rem] font-semibold uppercase tracking-wide text-ink/45">
                      you
                    </span>
                  )}
                  {seat.isBot && (
                    <span className="ml-2 rounded-full bg-grape/10 px-2 py-0.5 text-[0.6rem] font-semibold uppercase tracking-wide text-grape">
                      bot
                    </span>
                  )}
                </span>
                {seat.isHost && <Crown className="h-3.5 w-3.5 shrink-0 text-sunny" />}
                {!isMe && (
                  <button
                    type="button"
                    onClick={() => kick(seat)}
                    className="shrink-0 rounded-full border border-berry/30 px-2.5 py-1 text-xs font-semibold text-berry transition hover:bg-berry hover:text-white"
                  >
                    Kick
                  </button>
                )}
              </div>
            );
          })}
          {!safeSeats.length && (
            <p className="py-4 text-center text-sm text-ink/45">No players in the room.</p>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
