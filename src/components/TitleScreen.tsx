import type {ArenaShapeId} from '../engine/ArenaShape';
import {ArenaPicker} from './ArenaPicker';
import type {WaveProfile} from '../engine/WaveSchema';
import type {QualityMode} from '../v2/runtime/v2Flags';
import type {ScoreRecord} from '../utils/leaderboardStore';
import type {PersonalBestRecord} from '../utils/personalBestStore';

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
  qualityMode?: QualityMode;
  onToggleQuality?: () => void;
  is3D?: boolean;
  onSwitchRenderer?: () => void;
}

const CONTROL =
  'min-h-11 border border-storm-violet/50 bg-storm-ink px-4 text-base text-storm-paper hover:border-storm-paper';

function Toggle({label, on, onToggle}: {label: string; on: boolean; onToggle: () => void}) {
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-pressed={on}
      className={`${CONTROL} flex items-center justify-between gap-4`}
    >
      <span>{label}</span>
      <strong className={on ? 'text-storm-lime' : 'text-storm-violet'}>{on ? 'On' : 'Off'}</strong>
    </button>
  );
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
  qualityMode,
  onToggleQuality,
  is3D,
  onSwitchRenderer,
}: TitleScreenProps) {
  const leader = topScores[0];

  return (
    <section
      aria-label="Vector Storm Title"
      className="flex w-full max-w-2xl flex-col items-start text-storm-paper tabular-nums"
    >
      <h1 className="type-wide text-6xl sm:text-7xl xl:text-8xl 2xl:text-9xl">
        VECTOR
        <br />
        STORM
      </h1>
      <p className="mt-6 max-w-md text-xl font-medium leading-snug sm:text-2xl">
        Survive 60 seconds against an AI Director that learns your moves.
      </p>

      <div className="mt-8 flex flex-wrap items-center gap-6">
        <button
          type="button"
          onClick={onPlay}
          className="type-wide min-h-16 bg-storm-lime px-12 text-3xl text-storm-ink hover:bg-storm-paper"
        >
          Play
        </button>
        <span className="text-lg text-storm-paper/80">or press Enter</span>
      </div>

      {!kiosk && onSelectArenaShape && (
        <div className="mt-6">
          <ArenaPicker value={selectedArenaShape} onChange={onSelectArenaShape} />
        </div>
      )}

      <dl className="mt-8 flex flex-wrap gap-x-10 gap-y-3 text-lg">
        <div>
          <dt className="text-base text-storm-violet">Move</dt>
          <dd className="font-semibold">WASD or arrows</dd>
        </div>
        <div>
          <dt className="text-base text-storm-violet">Dash through beams</dt>
          <dd className="font-semibold">Space or click</dd>
        </div>
        {leader && (
          <div>
            <dt className="text-base text-storm-violet">Score to beat today</dt>
            <dd className="font-semibold">
              {leader.score.toLocaleString()} by {leader.initials}
            </dd>
          </div>
        )}
        {personalBest && personalBest.totalRuns > 0 && (
          <div>
            <dt className="text-base text-storm-violet">Longest run today</dt>
            <dd className="font-semibold">{Math.floor(personalBest.longestSurvivalMs / 1000)}s</dd>
          </div>
        )}
      </dl>

      <div className="mt-8 flex flex-wrap gap-3">
        <details className="group relative">
          <summary className={`${CONTROL} flex w-fit cursor-pointer list-none items-center`}>
            <span className="group-open:hidden">Settings</span>
            <span className="hidden group-open:inline">Close settings</span>
          </summary>
          <div className="absolute bottom-full left-0 z-10 mb-3 grid lg:bottom-0 lg:left-full lg:mb-0 lg:ml-4 w-[min(36rem,calc(100vw-3rem))] gap-3 border border-storm-violet/50 bg-storm-ink p-5 sm:grid-cols-2">
            <Toggle label="Sound" on={!muted} onToggle={onToggleMute} />
            <Toggle label="Reduced flash" on={reducedFlash} onToggle={onToggleReducedFlash} />
            {!kiosk && <Toggle label="Mouse steering" on={mouseFollow} onToggle={onToggleMouseFollow} />}
            {onToggleQuality && (
              <Toggle label="Full 3D quality" on={qualityMode === 'full'} onToggle={onToggleQuality} />
            )}
            {!kiosk && (
              <label className="flex flex-col gap-1 text-base text-storm-violet">
                Wave
                <select
                  name="wave"
                  value={selectedProfileId}
                  onChange={e => onSelectProfile(e.target.value)}
                  className={CONTROL}
                >
                  {profiles.map(p => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {!kiosk && onSwitchRenderer && (
              <button type="button" onClick={onSwitchRenderer} className={`${CONTROL} text-left`}>
                {is3D ? 'Play the 2D version' : 'Play the 3D version'}
              </button>
            )}
            <p className="text-base text-storm-paper/80 sm:col-span-2">
              Pause with Esc or P, restart with R, mute with M. Runs fully offline.
            </p>
          </div>
        </details>
        {!kiosk && onOpenLeaderboardWindow && (
          <button type="button" onClick={onOpenLeaderboardWindow} className={CONTROL}>
            Leaderboard
          </button>
        )}
      </div>
    </section>
  );
}
