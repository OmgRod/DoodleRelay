export default function StatsGrid({ items }) {
  return (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
      {items.map((item) => (
        <div key={item.label} className="rounded-2xl border border-ink/10 bg-white px-4 py-3">
          <p className="text-[0.6rem] font-bold uppercase tracking-[0.16em] text-ink/40">
            {item.label}
          </p>
          <p className="mt-1 font-display text-2xl font-semibold text-ink">{item.value}</p>
        </div>
      ))}
    </div>
  );
}