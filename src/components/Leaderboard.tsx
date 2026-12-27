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
      className={`border border-[#A99BCB]/40 bg-[#11151B]/95 p-4 text-[#E8E3D8] tabular-nums ${
        compact ? 'w-full' : 'mx-auto w-full max-w-5xl p-6'
      }`}
    >
      {highScoreBanner && (
        <div role="status" className="mb-4 border-y border-[#E9B85C] bg-[#E9B85C]/10 px-4 py-4 text-center font-mono text-2xl font-black tracking-wider text-[#E9B85C]">
          NEW HIGH SCORE — {highScoreBanner.initials}: {highScoreBanner.score.toLocaleString()}
        </div>
      )}

      {liveTelemetry && !compact && (
        <div className="mb-5 grid grid-cols-2 gap-3 border-y border-[#A99BCB]/30 py-4 sm:grid-cols-4">
          <div>
            <div className="text-xs uppercase tracking-wider text-[#E8E3D8]/70">Live Timer</div>
            <div className="font-mono text-3xl font-bold text-[#E8E3D8]">
              {Math.max(0, 60 - liveTelemetry.runTimeMs / 1000).toFixed(1)}s
            </div>
          </div>
          <div>
            <div className="text-xs uppercase tracking-wider text-[#E8E3D8]/70">Live Score</div>
            <div className="font-mono text-3xl font-bold text-[#D4F36A]">
              {Math.round(liveTelemetry.score).toLocaleString()}
            </div>
          </div>
          <div>
            <div className="text-xs uppercase tracking-wider text-[#E8E3D8]/70">Clutch</div>
            <div className="font-mono text-3xl font-bold text-[#E9B85C]">
              {liveTelemetry.multiplier.toFixed(2)}x
            </div>
          </div>
          <div>
            <div className="text-xs uppercase tracking-wider text-[#A99BCB]">AI Director</div>
            <div className="font-mono text-sm font-semibold text-[#A99BCB]">
              {liveTelemetry.callout?.label ?? 'TRACKING'}
            </div>
          </div>
        </div>
      )}

      <div className="mb-3 flex items-center justify-between">
        <h2 className={`font-bold uppercase tracking-[0.15em] text-[#E9B85C] ${compact ? 'text-sm' : 'text-3xl'}`}>{title}</h2>
        {!compact && (
          <span className="font-mono text-[11px] text-[#E8E3D8]/70">
            Ctrl+Shift+L Clear · Ctrl+Shift+E Export CSV
          </span>
        )}
      </div>

      {scores.length === 0 ? (
        <p className="border-y border-[#A99BCB]/25 px-3 py-4 text-center font-mono text-sm text-[#E8E3D8]/80">
          No runs recorded yet today. Be the first on the board.
        </p>
      ) : (
        <ol className="flex flex-col gap-1.5">
          {(compact ? scores.slice(0, 5) : scores).map((rec, index) => (
            <li
              key={`${rec.initials}-${rec.timestamp}`}
              className={`flex items-center justify-between gap-3 border-b border-[#A99BCB]/25 px-3 font-mono ${compact ? 'py-3 text-sm' : 'py-4 text-xl sm:text-2xl'}`}
            >
              <div className="flex items-center gap-3">
                <span className="w-9 text-[#E9B85C]">#{index + 1}</span>
                <span className="font-bold text-[#E8E3D8]">{rec.initials}</span>
                {!compact && <span className="hidden text-xs text-[#A99BCB] md:inline">{rec.scoutRead}</span>}
                {rec.cleared && (
                  <span className="border border-[#D4F36A]/40 px-1.5 py-0.5 text-[10px] font-bold text-[#D4F36A]">
                    CLEAR
                  </span>
                )}
              </div>
              <div className="flex items-center gap-4">
                {!compact && (
                  <span className="text-sm text-[#E9B85C]">{rec.peakMult.toFixed(2)}x</span>
                )}
                <span className="font-bold text-[#E8E3D8]">{rec.score.toLocaleString()}</span>
              </div>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
