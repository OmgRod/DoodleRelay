import Timer from "./Timer";

const TONES = {
  ink: "bg-ink",
  berry: "bg-berry",
  ocean: "bg-ocean",
  grape: "bg-grape",
};

export default function StageBar({ label, value, deadline, seconds, tone = "ink" }) {
  return (
    <div className="flex shrink-0 items-center gap-2.5 rounded-2xl border border-ink/10 bg-white px-2.5 py-2 sm:gap-3 sm:px-4">
      <span
        className={`hidden shrink-0 rounded-full px-2.5 py-1 text-[0.6rem] font-bold uppercase tracking-[0.14em] text-white sm:inline ${
          TONES[tone] || TONES.ink
        }`}
      >
        {label}
      </span>
      <p className="line-clamp-1 min-w-0 flex-1 font-display text-sm font-semibold text-ink sm:text-lg lg:line-clamp-2">
        {value}
      </p>
      <div className="w-24 shrink-0 sm:w-40">
        <Timer deadline={deadline} seconds={seconds} />
      </div>
    </div>
  );
}