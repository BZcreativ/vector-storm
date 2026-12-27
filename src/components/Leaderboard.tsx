import type { ScoreRecord } from '../utils/leaderboardStore';
import type { HudSnapshot } from './AiBrainHud';

interface LeaderboardProps {
  scores: readonly ScoreRecord[];
  liveTelemetry?: HudSnapshot | null;
  highScoreBanner?: ScoreRecord | null;
}

/** Second-screen show: today's top ten beside the run being played right now. */
export function Leaderboard({ scores, liveTelemetry = null, highScoreBanner = null }: LeaderboardProps) {
  const leader = scores[0];
  const maxHeat = liveTelemetry ? Math.max(0.25, ...liveTelemetry.heatmap) : 1;

  return (
    <main className="grid min-h-screen gap-x-16 gap-y-10 bg-storm-ink p-6 text-storm-paper tabular-nums lg:h-screen lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] lg:p-12">
      <section aria-label="Today's top ten" className="flex min-h-0 flex-col">
        <h1 className="type-wide text-4xl xl:text-6xl">Today&apos;s top ten</h1>
        {scores.length === 0 ? (
          <p className="mt-8 max-w-lg text-3xl leading-snug text-storm-paper/80">
            Nobody has set a score yet today. First run takes the top spot.
          </p>
        ) : (
          <ol className="mt-8 flex min-h-0 flex-1 flex-col">
            {scores.slice(0, 10).map((rec, index) => (
              <li
                key={`${rec.initials}-${rec.timestamp}`}
                className={`grid min-h-0 max-h-24 flex-1 grid-cols-[4rem_7rem_minmax(0,1fr)_auto] items-center gap-4 border-t border-storm-violet/30 ${
                  index === 0 ? 'text-4xl font-extrabold xl:text-5xl' : 'text-2xl font-semibold xl:text-3xl'
                }`}
              >
                <span className="text-storm-violet">{index + 1}</span>
                <span>{rec.initials}</span>
                <span className="truncate text-xl font-normal text-storm-paper/70">
                  {rec.cleared ? 'Cleared the storm' : `Lasted ${Math.floor(rec.survivalMs / 1000)}s`}
                </span>
                <span>{rec.score.toLocaleString()}</span>
              </li>
            ))}
          </ol>
        )}
      </section>

      <section aria-label="Live run" className="flex min-h-0 flex-col justify-between gap-8">
        {liveTelemetry ? (
          <>
            <div>
              <h2 className="text-2xl font-semibold text-storm-violet">
                {liveTelemetry.isAttract ? 'Demo run' : 'Playing now'}
              </h2>
              <p className="type-wide mt-3 text-7xl xl:text-9xl">
                {Math.round(liveTelemetry.score).toLocaleString()}
              </p>
              <p className="mt-4 text-3xl font-semibold">
                {Math.max(0, 60 - liveTelemetry.runTimeMs / 1000).toFixed(1)}s left{' '}
                <span className="ml-6 text-storm-amber">{liveTelemetry.multiplier.toFixed(2)}x clutch</span>
              </p>
            </div>
            <div>
              <h2 className="text-2xl font-semibold text-storm-violet">What the AI Director sees</h2>
              <div aria-hidden="true" className="mt-4 grid aspect-square w-full max-w-[min(24rem,38vh)] grid-cols-5 gap-1.5">
                {liveTelemetry.heatmap.map((heat, cell) => (
                  <div
                    key={cell}
                    className="border border-storm-violet/30"
                    style={{ backgroundColor: `rgb(var(--violet) / ${(heat / maxHeat) ** 2})` }}
                  />
                ))}
              </div>
              <p className="mt-4 text-3xl font-semibold">
                <span className="inline-block lowercase first-letter:uppercase">
                  {liveTelemetry.callout?.label ?? 'Learning your habits'}
                </span>
              </p>
            </div>
          </>
        ) : (
          <div className="my-auto">
            <h2 className="type-wide text-5xl xl:text-7xl">Your turn</h2>
            <p className="mt-6 max-w-md text-3xl leading-snug text-storm-paper/80">
              {leader
                ? `Beat ${leader.initials} at ${leader.score.toLocaleString()} and take the top spot.`
                : 'Survive 60 seconds. The AI Director learns how you move.'}
            </p>
          </div>
        )}
      </section>

      {highScoreBanner && (
        <div
          role="status"
          className="record-in fixed inset-0 z-20 flex flex-col items-center justify-center gap-6 bg-storm-lime text-center text-storm-ink"
        >
          <p className="text-4xl font-bold">New high score today</p>
          <p className="type-wide text-[min(26vw,40vh)]">{highScoreBanner.initials}</p>
          <p className="type-wide text-7xl">{highScoreBanner.score.toLocaleString()}</p>
        </div>
      )}
    </main>
  );
}
