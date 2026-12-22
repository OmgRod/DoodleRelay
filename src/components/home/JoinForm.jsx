import { useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { ArrowRight } from "lucide-react";
import { normalizeCode, isCompleteCode } from "@/lib/relay/code";

export default function JoinForm() {
  const navigate = useNavigate();
  const [code, setCode] = useState("");
  const [touched, setTouched] = useState(false);
  const ready = isCompleteCode(code);

  const submit = (e) => {
    e.preventDefault();
    setTouched(true);
    if (!ready) return;
    navigate({ to: "/room/$code", params: { code: normalizeCode(code) } });
  };

  return (
    <form onSubmit={submit} className="w-full">
      <div className="flex items-center gap-2 rounded-full border border-ink/15 bg-white p-1.5 pl-4 shadow-sm focus-within:border-ink/40">
        <input
          value={code}
          onChange={(e) => setCode(normalizeCode(e.target.value))}
          placeholder="Room code"
          maxLength={9}
          aria-label="Room code"
          className="min-w-0 flex-1 bg-transparent py-2.5 font-mono text-sm uppercase tracking-[0.18em] text-ink outline-none placeholder:tracking-normal placeholder:text-ink/35"
        />
        <button
          type="submit"
          className="shrink-0 rounded-full bg-berry px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-berry/90 active:scale-[0.98]"
        >
          Join
        </button>
      </div>
      {touched && !ready && (
        <p className="mt-2 pl-1 text-xs text-berry">Enter the full 8-character code.</p>
      )}
    </form>
  );
}