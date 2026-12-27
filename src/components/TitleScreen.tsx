import type { WaveProfile } from '../engine/WaveSchema';
import type { ScoreRecord } from '../utils/leaderboardStore';
import { Leaderboard } from './Leaderboard';

interface TitleScreenProps {
  kiosk: boolean;
  muted: boolean;
  mouseFollow: boolean;
  reducedFlash: boolean;
  selectedProfileId: string;
  profiles: readonly WaveProfile[];
  topScores: readonly ScoreRecord[];
  onPlay: () => void;
  onToggleMouseFollow: () => void;
  onToggleMute: () => void;
  onToggleReducedFlash: () => void;
  onSelectProfile: (id: string) => void;
  onOpenLeaderboardWindow?: () => void;
}

export function TitleScreen({
  kiosk,
  muted,
  mouseFollow,
  reducedFlash,
  selectedProfileId,
  profiles,
  topScores,
  onPlay,
  onToggleMouseFollow,
  onToggleMute,
  onToggleReducedFlash,
  onSelectProfile,
  onOpenLeaderboardWindow,
}: TitleScreenProps) {
  return (
    <section
      aria-label="Vector Storm Title"
      className="mx-auto grid w-full max-w-5xl gap-6 lg:grid-cols-[1.2fr_0.9fr]"
    >
      <div className="flex flex-col justify-between rounded-2xl border border-slate-800 bg-[#0A1226]/95 p-7 shadow-2xl">
        <div>
          <p className="font-mono text-xs font-semibold uppercase tracking-[0.28em] text-cyan-400">
            60-Second Neon Survival Arcade
          </p>
          <h1 className="mt-2 text-5xl font-black tracking-[0.18em] text-white sm:text-6xl">
            VECTOR STORM
          </h1>
          <p className="mt-4 max-w-xl text-sm leading-relaxed text-slate-300">
            Survive 60 seconds while an Adaptive AI Director profiles your movement habits and
            answers them live. Graze hazards for Clutch multipliers and dash cleanly through beams.
          </p>

          <div className="mt-5 rounded-xl border border-cyan-500/30 bg-[#060B19] px-4 py-3 font-mono text-xs text-cyan-200">
            Move: <strong>WASD / Arrows</strong> · Phase Dash: <strong>Space / Click</strong> ·
            Pause: <strong>Esc / P</strong> · Restart: <strong>R</strong> · Mute: <strong>M</strong>
          </div>
        </div>

        <div className="mt-6 flex flex-col gap-4">
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={onPlay}
              className="rounded-xl bg-cyan-400 px-8 py-3.5 text-base font-black uppercase tracking-[0.2em] text-slate-950 shadow-lg hover:bg-cyan-300 focus:outline-none focus:ring-2 focus:ring-cyan-300"
            >
              PLAY (ENTER)
            </button>

            {!kiosk && onOpenLeaderboardWindow && (
              <button
                type="button"
                onClick={onOpenLeaderboardWindow}
                className="rounded-xl border border-slate-700 px-4 py-3 text-xs font-semibold uppercase tracking-wider text-slate-200 hover:bg-slate-800"
              >
                2nd Monitor Leaderboard
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 pt-1">
            {!kiosk && (
              <button
                type="button"
                onClick={onToggleMouseFollow}
                aria-pressed={mouseFollow}
                className={`rounded-lg border px-3 py-1.5 font-mono text-xs ${
                  mouseFollow
                    ? 'border-cyan-400 bg-cyan-500/15 text-cyan-300'
                    : 'border-slate-700 bg-[#060B19] text-slate-300'
                }`}
              >
                Mouse Follow: {mouseFollow ? 'ON' : 'OFF'}
              </button>
            )}

            <button
              type="button"
              onClick={onToggleReducedFlash}
              aria-pressed={reducedFlash}
              className={`rounded-lg border px-3 py-1.5 font-mono text-xs ${
                reducedFlash
                  ? 'border-amber-400 bg-amber-500/15 text-amber-300'
                  : 'border-slate-700 bg-[#060B19] text-slate-300'
              }`}
            >
              Reduced Flash: {reducedFlash ? 'ON' : 'OFF'}
            </button>

            <button
              type="button"
              onClick={onToggleMute}
              aria-pressed={muted}
              className={`rounded-lg border px-3 py-1.5 font-mono text-xs ${
                muted
                  ? 'border-pink-400 bg-pink-500/15 text-pink-300'
                  : 'border-slate-700 bg-[#060B19] text-slate-300'
              }`}
            >
              Audio: {muted ? 'MUTED' : 'ON'}
            </button>

            {!kiosk && (
              <label className="flex items-center gap-2 rounded-lg border border-slate-700 bg-[#060B19] px-3 py-1.5 font-mono text-xs text-slate-300">
                <span>Wave:</span>
                <select
                  value={selectedProfileId}
                  onChange={e => onSelectProfile(e.target.value)}
                  className="bg-transparent text-cyan-300 focus:outline-none"
                >
                  {profiles.map(p => (
                    <option key={p.id} value={p.id} className="bg-[#060B19] text-slate-100">
                      {p.name}
                    </option>
                  ))}
                </select>
              </label>
            )}
          </div>

          <p className="text-[11px] font-mono text-slate-500">
            Built for the Sky&apos;s The Limit Hackathon 2026 · 100% Client-Side Offline Arcade
          </p>
        </div>
      </div>

      <Leaderboard scores={topScores.slice(0, 5)} title="Today's Top 5" compact />
    </section>
  );
}
