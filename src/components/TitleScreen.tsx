import {ARENA_SHAPES, type ArenaShapeId} from '../engine/ArenaShape';
import type {WaveProfile} from '../engine/WaveSchema';
import type {ScoreRecord} from '../utils/leaderboardStore';
import type {PersonalBestRecord} from '../utils/personalBestStore';
import {Leaderboard} from './Leaderboard';

interface TitleScreenProps {
  kiosk: boolean;
  muted: boolean;
  mouseFollow: boolean;
  reducedFlash: boolean;
  selectedProfileId: string;
  selectedArenaShape?: ArenaShapeId;
  profiles: readonly WaveProfile[];
  topScores: readonly ScoreRecord[];
  onPlay: () => void;
  onToggleMouseFollow: () => void;
  onToggleMute: () => void;
  onToggleReducedFlash: () => void;
  onSelectProfile: (id: string) => void;
  onSelectArenaShape?: (shape: ArenaShapeId) => void;
  onOpenLeaderboardWindow?: () => void;
  personalBest?: PersonalBestRecord;
}

export function TitleScreen({
  kiosk,
  muted,
  mouseFollow,
  reducedFlash,
  selectedProfileId,
  selectedArenaShape = 'square',
  profiles,
  topScores,
  onPlay,
  onToggleMouseFollow,
  onToggleMute,
  onToggleReducedFlash,
  onSelectProfile,
  onSelectArenaShape,
  onOpenLeaderboardWindow,
  personalBest,
}: TitleScreenProps) {
  return (
    <section
      aria-label="Vector Storm Title"
      className="mx-auto grid w-full max-w-5xl gap-6 text-[#E8E3D8] tabular-nums lg:grid-cols-[1.2fr_0.9fr]"
    >
      <div className="flex flex-col justify-between border border-[#A99BCB]/40 bg-[#11151B]/95 p-7">
        <div>
          <p className="font-mono text-xs font-semibold uppercase tracking-[0.28em] text-[#A99BCB]">
            V2 / THE SPATIAL INSTRUMENT
          </p>
          <h1 className="mt-2 text-5xl font-black tracking-tight text-[#E8E3D8] sm:text-6xl">
            VECTOR STORM
          </h1>
          <p className="mt-5 text-3xl font-black leading-tight text-[#E8E3D8] sm:text-4xl">
            MOVE. DASH.<br />SURVIVE 60 SECONDS.
          </p>
          {personalBest && personalBest.totalRuns > 0 && (
            <p className="mt-4 border-l-2 border-[#D4F36A] pl-3 font-mono text-sm font-bold text-[#D4F36A]">
              TODAY / PERSONAL BEST {personalBest.bestScore.toLocaleString()} PTS · {Math.floor(personalBest.longestSurvivalMs / 1000)}s
            </p>
          )}
          <p className="mt-4 max-w-xl text-sm leading-relaxed text-[#E8E3D8]/80">
            Survive 60 seconds while an Adaptive AI Director profiles your movement habits and
            answers them live. Graze hazards for Clutch multipliers and dash cleanly through beams.
          </p>

          <div className="mt-5 border-y border-[#A99BCB]/30 px-0 py-3 font-mono text-sm text-[#E8E3D8]">
            Move: <strong>WASD / Arrows</strong> · Phase Dash: <strong>Space / Click</strong> ·
            Pause: <strong>Esc / P</strong> · Restart: <strong>R</strong> · Mute: <strong>M</strong>
          </div>
        </div>

        <div className="mt-6 flex flex-col gap-4">
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={onPlay}
              className="bg-[#D4F36A] px-8 py-4 text-2xl font-black uppercase tracking-wider text-[#11151B] hover:bg-[#E8E3D8] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#D4F36A]"
            >
              PLAY (ENTER)
            </button>

            {!kiosk && onOpenLeaderboardWindow && (
              <button
                type="button"
                onClick={onOpenLeaderboardWindow}
                className="border border-[#A99BCB]/40 px-4 py-3 text-xs font-semibold uppercase tracking-wider text-[#E8E3D8] hover:bg-[#A99BCB]/10"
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
                className={`border px-3 py-1.5 font-mono text-xs ${
                  mouseFollow
                    ? 'border-[#D4F36A] bg-[#D4F36A]/10 text-[#D4F36A]'
                    : 'border-[#A99BCB]/30 bg-[#11151B] text-[#E8E3D8]'
                }`}
              >
                Mouse Follow: {mouseFollow ? 'ON' : 'OFF'}
              </button>
            )}

            <button
              type="button"
              onClick={onToggleReducedFlash}
              aria-pressed={reducedFlash}
              className={`border px-3 py-1.5 font-mono text-xs ${
                reducedFlash
                  ? 'border-[#E9B85C] bg-[#E9B85C]/10 text-[#E9B85C]'
                  : 'border-[#A99BCB]/30 bg-[#11151B] text-[#E8E3D8]'
              }`}
            >
              Reduced Flash: {reducedFlash ? 'ON' : 'OFF'}
            </button>

            <button
              type="button"
              onClick={onToggleMute}
              aria-pressed={muted}
              className={`border px-3 py-1.5 font-mono text-xs ${
                muted
                  ? 'border-[#A99BCB] bg-[#A99BCB]/10 text-[#A99BCB]'
                  : 'border-[#A99BCB]/30 bg-[#11151B] text-[#E8E3D8]'
              }`}
            >
              Audio: {muted ? 'MUTED' : 'ON'}
            </button>

            {!kiosk && (
              <label className="flex items-center gap-2 border border-[#A99BCB]/30 bg-[#11151B] px-3 py-1.5 font-mono text-xs text-[#E8E3D8]">
                <span>Wave:</span>
                <select
                  value={selectedProfileId}
                  onChange={e => onSelectProfile(e.target.value)}
                  className="bg-transparent text-[#E8E3D8] focus-visible:outline focus-visible:outline-[#D4F36A]"
                >
                  {profiles.map(p => (
                    <option key={p.id} value={p.id} className="bg-[#11151B] text-[#E8E3D8]">
                      {p.name}
                    </option>
                  ))}
                </select>
              </label>
            )}

            {!kiosk && onSelectArenaShape && (
              <label className="flex items-center gap-2 border border-[#A99BCB]/30 bg-[#11151B] px-3 py-1.5 font-mono text-xs text-[#E8E3D8]">
                <span>Chamber:</span>
                <select
                  aria-label="Chamber"
                  value={selectedArenaShape}
                  onChange={e => onSelectArenaShape(e.target.value as ArenaShapeId)}
                  className="bg-transparent text-[#E8E3D8] focus-visible:outline focus-visible:outline-[#D4F36A]"
                >
                  {ARENA_SHAPES.map(shape => (
                    <option key={shape.id} value={shape.id} className="bg-[#11151B] text-[#E8E3D8]">
                      {shape.code} · {shape.name}
                    </option>
                  ))}
                </select>
              </label>
            )}
          </div>

          <p className="text-[11px] font-mono text-[#E8E3D8]/60">
            PRECISION UNDER PRESSURE / 100% OFFLINE
          </p>
        </div>
      </div>

      <Leaderboard scores={topScores.slice(0, 5)} title="Today's Top 5" compact />
    </section>
  );
}
