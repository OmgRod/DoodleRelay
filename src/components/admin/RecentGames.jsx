export default function RecentGames({ games }) {
  return (
    <div className="mt-8">
      <h2 className="font-display text-lg font-semibold text-ink mb-3">Recent games</h2>
      <div className="rounded-2xl border border-ink/10 bg-white">
        <table className="w-full text-sm text-ink/60">
          <thead>
            <tr className="border-b border-ink/10">
              <th className="text-left pb-2 text-[0.65rem] font-semibold uppercase tracking-wider text-ink/40">Code</th>
              <th className="text-left pb-2 text-[0.65rem] font-semibold uppercase tracking-wider text-ink/40">Player</th>
              <th className="text-left pb-2 text-[0.65rem] font-semibold uppercase tracking-wider text-ink/40">Players</th>
              <th className="text-left pb-2 text-[0.65rem] font-semibold uppercase tracking-wider text-ink/40">Rounds</th>
              <th className="text-left pb-2 text-[0.65rem] font-semibold uppercase tracking-wider text-ink/40">When</th>
            </tr>
          </thead>
          <tbody>
            {(games || []).map((game) => (
              <tr key={game.id} className="border-b border-ink/5 last:border-0">
                <td className="py-2 text-ink">{game.code}</td>
                <td className="py-2 text-ink">{game.player}</td>
                <td className="py-2 text-ink">{game.players}</td>
                <td className="py-2 text-ink">{game.rounds}</td>
                <td className="py-2 text-ink">{game.when || "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
