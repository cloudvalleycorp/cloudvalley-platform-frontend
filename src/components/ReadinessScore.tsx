type Pillar = { name: string; score: number };

export function ReadinessScore({ score, pillars }: { score: number; pillars: Pillar[] }) {
  return (
    <div className="border border-border rounded-btn bg-surface-card p-8">
      <div className="flex items-baseline gap-2">
        <span className="text-display-lg font-medium tracking-heading text-text">{score}</span>
        <span className="text-xl text-text-secondary">/100</span>
      </div>
      <p className="mt-1 text-base text-text-secondary">Readiness score</p>

      <div className="mt-8 space-y-4">
        {pillars.map((p) => (
          <div key={p.name}>
            <div className="flex justify-between text-xs mb-2">
              <span className="text-text-secondary">{p.name}</span>
              <span className="text-text tabular-nums">{p.score}%</span>
            </div>
            <div className="h-1 w-full bg-surface-sidebar rounded-full overflow-hidden">
              <div
                className="h-full bg-text transition-all duration-150"
                style={{ width: `${p.score}%` }}
              />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
