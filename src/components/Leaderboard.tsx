import type { ScoreRecord } from '../utils/leaderboardStore';
import type { HudSnapshot } from './AiBrainHud';

interface LeaderboardProps {
  scores: readonly ScoreRecord[];
  title?: string;
  compact?: boolean;
  liveTelemetry?: HudSnapshot | null;
  highScoreBanner?: ScoreRecord | null;
}

export function Leaderboard({
  scores,
  title = "Today's Top Scores",
  compact = false,
  liveTelemetry = null,
  highScoreBanner = null,
}: LeaderboardProps) {
  return (
    <section
      aria-label={title}
      className={`rounded-xl border border-slate-800 bg-[#0A1226]/95 p-4 text-slate-100 ${
        compact ? 'w-full' : 'mx-auto w-full max-w-5xl p-6'
      }`}
    >
      {highScoreBanner && (
        <div className="mb-4 rounded-xl border border-amber-400 bg-amber-400/20 px-4 py-3 text-center font-mono text-lg font-black tracking-wider text-amber-300">
          NEW HIGH SCORE — {highScoreBanner.initials}: {highScoreBanner.score.toLocaleString()}
        </div>
      )}

      {liveTelemetry && !compact && (
        <div className="mb-5 grid grid-cols-2 gap-3 rounded-xl border border-cyan-500/30 bg-[#060B19] p-4 sm:grid-cols-4">
          <div>
            <div className="text-[11px] uppercase tracking-wider text-slate-400">Live Timer</div>
            <div className="font-mono text-2xl font-bold text-white">
              {Math.max(0, 60 - liveTelemetry.runTimeMs / 1000).toFixed(1)}s
            </div>
          </div>
          <div>
            <div className="text-[11px] uppercase tracking-wider text-slate-400">Live Score</div>
            <div className="font-mono text-2xl font-bold text-cyan-300">
              {Math.round(liveTelemetry.score).toLocaleString()}
            </div>
          </div>
          <div>
            <div className="text-[11px] uppercase tracking-wider text-slate-400">Clutch</div>
            <div className="font-mono text-2xl font-bold text-amber-300">
              {liveTelemetry.multiplier.toFixed(2)}x
            </div>
          </div>
          <div>
            <div className="text-[11px] uppercase tracking-wider text-slate-400">AI Director</div>
            <div className="font-mono text-xs font-semibold text-pink-300">
              {liveTelemetry.callout?.label ?? 'TRACKING'}
            </div>
          </div>
        </div>
      )}

      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-xs font-semibold uppercase tracking-[0.2em] text-cyan-400">{title}</h2>
        {!compact && (
          <span className="font-mono text-[11px] text-slate-400">
            Ctrl+Shift+L Clear · Ctrl+Shift+E Export CSV
          </span>
        )}
      </div>

      {scores.length === 0 ? (
        <p className="rounded-lg border border-slate-800/80 bg-[#060B19] px-3 py-4 text-center font-mono text-xs text-slate-400">
          No runs recorded yet today. Be the first on the board.
        </p>
      ) : (
        <ol className="flex flex-col gap-1.5">
          {scores.map((rec, index) => (
            <li
              key={`${rec.initials}-${rec.timestamp}`}
              className="flex items-center justify-between rounded-lg border border-slate-800 bg-[#060B19] px-3 py-2 font-mono text-xs"
            >
              <div className="flex items-center gap-3">
                <span className="w-6 text-slate-400">#{index + 1}</span>
                <span className="font-bold text-cyan-300">{rec.initials}</span>
                {!compact && <span className="text-slate-400">{rec.scoutRead}</span>}
                {rec.cleared && (
                  <span className="rounded bg-cyan-500/15 px-1.5 py-0.5 text-[10px] font-bold text-cyan-300">
                    CLEAR
                  </span>
                )}
              </div>
              <div className="flex items-center gap-4">
                {!compact && (
                  <span className="text-slate-400">{rec.peakMult.toFixed(2)}x</span>
                )}
                <span className="font-bold text-white">{rec.score.toLocaleString()}</span>
              </div>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
