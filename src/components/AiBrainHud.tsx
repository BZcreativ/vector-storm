import type { DirectorCallout } from '../engine/AdaptiveDirector';
import type { RunPhase } from '../engine/Simulation';

export interface HudSnapshot {
  runTimeMs: number;
  score: number;
  multiplier: number;
  shields: number;
  phase: RunPhase;
  dashCooldownMs: number;
  heatmap: number[];
  callout: DirectorCallout | null;
  adaptationsTriggered: number;
  shieldFlash: boolean;
  isAttract: boolean;
}

interface AiBrainHudProps {
  snapshot: HudSnapshot;
}

export function AiBrainHud({ snapshot }: AiBrainHudProps) {
  const remainingSec = Math.max(0, 60 - snapshot.runTimeMs / 1000);
  const targetSet = new Set(snapshot.callout?.targetCells ?? []);
  const dashReady = snapshot.dashCooldownMs <= 0;

  return (
    <aside
      aria-label="AI Brain HUD"
      className="flex flex-col gap-4 rounded-xl border border-slate-800 bg-[#0A1226]/95 p-4 text-slate-100 shadow-lg w-full lg:w-80 lg:shrink-0"
    >
      <div className="flex items-center justify-between border-b border-slate-800 pb-3">
        <div>
          <div className="text-[11px] font-semibold uppercase tracking-[0.2em] text-cyan-400">
            {snapshot.isAttract ? 'ATTRACT DEMO' : snapshot.phase}
          </div>
          <div className="font-mono text-3xl font-bold tabular-nums text-white">
            {remainingSec.toFixed(1)}s
          </div>
        </div>
        <div className="text-right">
          <div className="text-[11px] uppercase tracking-[0.18em] text-slate-400">Score</div>
          <div className="font-mono text-2xl font-bold tabular-nums text-cyan-300">
            {Math.round(snapshot.score).toLocaleString()}
          </div>
        </div>
      </div>

      <div className="flex items-center justify-between gap-3">
        <div>
          <div className="text-[11px] uppercase tracking-[0.16em] text-slate-400 mb-1">Shields</div>
          <div className="flex gap-1.5" aria-label={`Shields: ${snapshot.shields} of 3`}>
            {[0, 1, 2].map(idx => {
              const intact = idx < snapshot.shields;
              return (
                <span
                  key={idx}
                  className={`h-3.5 w-8 rounded-sm transition-colors ${
                    intact
                      ? snapshot.shieldFlash
                        ? 'bg-white'
                        : 'bg-cyan-400'
                      : 'bg-slate-800 border border-slate-700'
                  }`}
                />
              );
            })}
          </div>
        </div>

        <div className="text-right">
          <div className="text-[11px] uppercase tracking-[0.16em] text-slate-400">Clutch</div>
          <div className="font-mono text-xl font-bold text-amber-400">
            {snapshot.multiplier.toFixed(2)}x
          </div>
        </div>
      </div>

      <div className="flex items-center justify-between text-xs font-mono">
        <span className="text-slate-400">PHASE DASH</span>
        <span className={dashReady ? 'text-cyan-300 font-bold' : 'text-slate-500'}>
          {dashReady ? 'READY' : `${(snapshot.dashCooldownMs / 1000).toFixed(1)}s`}
        </span>
      </div>

      <div>
        <div className="flex items-center justify-between mb-2">
          <span className="text-[11px] font-semibold uppercase tracking-[0.18em] text-slate-300">
            AI Threat Heatmap (5×5)
          </span>
          <span className="font-mono text-[11px] text-amber-300">
            Adapts: {snapshot.adaptationsTriggered}
          </span>
        </div>
        <div className="grid grid-cols-5 gap-1 rounded-lg bg-[#060B19] p-2 border border-slate-800/80">
          {snapshot.heatmap.map((value, idx) => {
            const isTargeted = targetSet.has(idx);
            const intensity = Math.min(1, value * 4.2);
            return (
              <div
                key={idx}
                className={`aspect-square rounded-sm border transition-colors ${
                  isTargeted ? 'border-amber-400 ring-1 ring-amber-400' : 'border-slate-900'
                }`}
                style={{
                  backgroundColor: isTargeted
                    ? `rgba(255, 184, 0, ${0.28 + intensity * 0.72})`
                    : `rgba(0, 174, 239, ${0.08 + intensity * 0.85})`,
                }}
                title={`Cell ${idx}: ${(value * 100).toFixed(1)}%`}
              />
            );
          })}
        </div>
      </div>

      <div
        className={`min-h-[3.25rem] rounded-lg border px-3 py-2 font-mono text-xs flex items-center ${
          snapshot.callout
            ? 'border-amber-400/70 bg-amber-500/15 text-amber-300 font-semibold'
            : 'border-slate-800 bg-[#060B19] text-slate-400'
        }`}
      >
        {snapshot.callout
          ? snapshot.callout.label
          : snapshot.runTimeMs < 15_000
            ? 'WARMUP: AI DIRECTOR OBSERVING...'
            : 'AI DIRECTOR MONITORING PATTERNS'}
      </div>
    </aside>
  );
}
