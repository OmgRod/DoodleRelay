export default function AdminStats({ stats }) {
  const tiles = [
    { label: "Players", value: stats.players },
    { label: "Games played", value: stats.games },
    { label: "Doodles saved", value: stats.doodles },
    { label: "AI doodles cached", value: stats.aiDoodles },
  ];

  return (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
      {tiles.map((tile) => (
        <div key={tile.label} className="rounded-2xl border border-ink/10 bg-white px-4 py-3">
          <p className="font-display text-2xl font-semibold text-ink">{tile.value}</p>
          <p className="mt-0.5 text-[0.65rem] font-semibold uppercase tracking-[0.12em] text-ink/40">
            {tile.label}
          </p>
        </div>
      ))}
    </div>
  );
}