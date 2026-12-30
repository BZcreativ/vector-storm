import { useEffect, useState } from 'react';
import { isAllowedInitials } from '../utils/profanityFilter';
import type { ScoutReport } from '../engine/ScoutReport';
import type { ScoreRecord } from '../utils/leaderboardStore';
import { buildCoachingLine, computeRunBadges, computeStormGrade } from '../engine/Coaching';
import type { RunBadge } from '../engine/Coaching';
import type { PersonalBestRecord } from '../utils/personalBestStore';
import type { ArenaShapeId } from '../engine/ArenaShape';
import { ArenaPicker } from './ArenaPicker';

interface ResultsScreenProps {
  report: ScoutReport;
  rank: number;
  qualifiesTopTen: boolean;
  initialsOpen: boolean;
  topScores: readonly ScoreRecord[];
  onSaveInitials: (initials: string) => void;
  onSkipInitials: () => void;
  onRetry: () => void;
  onTitle: () => void;
  coachingLine?: string;
  badges?: RunBadge[];
  personalBest?: PersonalBestRecord;
  selectedArenaShape: ArenaShapeId;
  onSelectArenaShape?: (shape: ArenaShapeId) => void;
}

/** Engine labels arrive in capitals; the screen shows them in sentence case. */
const SENTENCE = 'inline-block lowercase first-letter:uppercase';
const CHAR_WHEEL = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';

export function ResultsScreen({
  report,
  rank,
  qualifiesTopTen,
  initialsOpen,
  topScores,
  onSaveInitials,
  onSkipInitials,
  onRetry,
  onTitle,
  coachingLine,
  badges = computeRunBadges(report),
  personalBest,
  selectedArenaShape,
  onSelectArenaShape,
}: ResultsScreenProps) {
  const [slots, setSlots] = useState<[string, string, string]>(['A', 'A', 'A']);
  const [cursor, setCursor] = useState(0);
  const [rejectedMsg, setRejectedMsg] = useState<string | null>(null);

  const trySave = () => {
    const tag = slots.join('');
    if (!isAllowedInitials(tag)) {
      setSlots(['A', 'A', 'A']);
      setCursor(0);
      setRejectedMsg('That tag is blocked here. Pick another three characters.');
      return;
    }
    onSaveInitials(tag);
  };

  useEffect(() => {
    setSlots(['A', 'A', 'A']);
    setCursor(0);
    setRejectedMsg(null);
  }, [report.score, initialsOpen]);

  useEffect(() => {
    if (!initialsOpen) {
      return;
    }

    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onSkipInitials();
        return;
      }
      if (event.key === 'Enter') {
        event.preventDefault();
        trySave();
        return;
      }
      if (event.key === 'Backspace') {
        event.preventDefault();
        setCursor(c => Math.max(0, c - 1));
        setRejectedMsg(null);
        return;
      }
      if (event.key === 'ArrowLeft') {
        event.preventDefault();
        setCursor(c => (c + 2) % 3);
        return;
      }
      if (event.key === 'ArrowRight') {
        event.preventDefault();
        setCursor(c => (c + 1) % 3);
        return;
      }
      if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
        event.preventDefault();
        const delta = event.key === 'ArrowUp' ? 1 : -1;
        setSlots(prev => {
          const next: [string, string, string] = [...prev] as [string, string, string];
          const idx = CHAR_WHEEL.indexOf(next[cursor]);
          const nextIdx = (idx + delta + CHAR_WHEEL.length) % CHAR_WHEEL.length;
          next[cursor] = CHAR_WHEEL[nextIdx];
          return next;
        });
        setRejectedMsg(null);
        return;
      }
      if (/^[a-zA-Z0-9]$/.test(event.key)) {
        event.preventDefault();
        const ch = event.key.toUpperCase();
        setSlots(prev => {
          const next: [string, string, string] = [...prev] as [string, string, string];
          next[cursor] = ch;
          return next;
        });
        setCursor(c => Math.min(2, c + 1));
        setRejectedMsg(null);
      }
    };

    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [initialsOpen, slots, cursor, onSaveInitials, onSkipInitials]);

  const stats: [string, string][] = [
    ['Beams grazed', String(report.grazes)],
    ['Peak clutch', `${report.peakMultiplier.toFixed(2)}x`],
    ['Dashed through', String(report.phaseThroughs)],
    ['Closest call', report.closestCallU !== null ? `${report.closestCallU} u` : 'None'],
    ['Arena covered', `${report.arenaCoveragePct}%`],
    ['Director moves beaten', `${report.adaptationsSurvived} of ${report.adaptationsTriggered}`],
  ];

  return (
    <section
      aria-label="Scout Report Results"
      className="flex w-full items-end justify-between gap-12 text-storm-paper tabular-nums"
    >
      <div className="w-full max-w-2xl">
        <h2
          className={`text-2xl font-bold ${SENTENCE} ${report.cleared ? 'text-storm-lime' : 'text-storm-paper'}`}
        >
          {report.headline}
        </h2>
        <div className="mt-3 flex flex-wrap items-end gap-x-8 gap-y-3">
          <div className="type-wide text-7xl sm:text-8xl xl:text-9xl">{report.score.toLocaleString()}</div>
          <p className="pb-1 text-xl font-semibold">
            Number {rank} today
            <br />
            <span className="text-storm-lime">Storm grade {computeStormGrade(report)}</span>
          </p>
        </div>
        <p className="mt-5 text-xl leading-snug">
          {report.avgDodgeLeadMs !== null && (
            <>You left beam lanes {report.avgDodgeLeadMs} ms before they fired. </>
          )}
          The Director read you as{' '}
          <strong className="lowercase text-storm-violet">{report.scoutRead}</strong>.
        </p>
        {badges.length > 0 && (
          <ul aria-label="Run badges" className="mt-4 flex flex-wrap gap-x-6 gap-y-1 text-lg font-semibold">
            {badges.map(badge => (
              <li
                key={badge}
                className={`${SENTENCE} ${badge === 'NEW PERSONAL BEST' ? 'text-storm-lime' : 'text-storm-amber'}`}
              >
                {badge}
              </li>
            ))}
          </ul>
        )}

        <dl className="mt-4 grid grid-cols-2 gap-x-8 gap-y-3 border-y border-storm-violet/30 py-3 sm:grid-cols-3">
          {stats.map(([label, value]) => (
            <div key={label}>
              <dt className="text-base text-storm-violet">{label}</dt>
              <dd className="text-xl font-semibold">{value}</dd>
            </div>
          ))}
        </dl>

        {initialsOpen && qualifiesTopTen ? (
          <div className="mt-6">
            <h3 className="text-xl font-bold">You made today&apos;s top ten</h3>
            <p className="mt-1 text-base text-storm-paper/80">
              Type three letters or numbers, then press Enter. Esc skips.
            </p>
            <div className="mt-4 flex items-stretch gap-3">
              {slots.map((ch, idx) => (
                <button
                  key={idx}
                  type="button"
                  aria-label={`Initial ${idx + 1}: ${ch}`}
                  onClick={() => setCursor(idx)}
                  className={`type-wide h-20 w-20 border-2 bg-storm-ink text-4xl ${
                    cursor === idx ? 'border-storm-lime text-storm-lime' : 'border-storm-violet/50'
                  }`}
                >
                  {ch}
                </button>
              ))}
              <button
                type="button"
                onClick={trySave}
                className="ml-3 bg-storm-lime px-8 text-2xl font-extrabold text-storm-ink hover:bg-storm-paper"
              >
                Save
              </button>
            </div>
            {rejectedMsg && (
              <p role="status" className="mt-3 text-base font-semibold text-storm-amber">
                {rejectedMsg}
              </p>
            )}
          </div>
        ) : (
          <>
            <p className="mt-4 max-w-xl text-2xl font-semibold leading-snug">
              <span className="block text-base font-normal text-storm-violet">Next run</span>
              {coachingLine ?? buildCoachingLine(report, null)}
            </p>
            <div className="mt-4 flex flex-wrap items-end gap-3 lg:w-max lg:flex-nowrap">
              <button
                type="button"
                onClick={onRetry}
                className="type-wide min-h-16 bg-storm-lime px-10 text-3xl text-storm-ink hover:bg-storm-paper"
              >
                Retry
              </button>
              <button
                type="button"
                onClick={onTitle}
                className="min-h-16 whitespace-nowrap border border-storm-violet/50 bg-storm-ink px-6 text-lg font-semibold hover:border-storm-paper"
              >
                Main menu
              </button>
              {onSelectArenaShape && (
                <div className="lg:ml-3">
                  <ArenaPicker value={selectedArenaShape} onChange={onSelectArenaShape} />
                </div>
              )}
              <span className="hidden whitespace-nowrap pb-4 pl-3 text-lg text-storm-paper/80 2xl:inline">
                or press R
              </span>
            </div>
          </>
        )}
      </div>

      {topScores.length > 0 && (
        <div className="hidden w-72 shrink-0 bg-storm-ink/85 p-5 xl:block">
          <h3 className="text-lg font-bold">Today&apos;s best</h3>
          <ol className="mt-2">
            {topScores.slice(0, 5).map((rec, idx) => (
              <li
                key={`${rec.initials}-${rec.timestamp}`}
                className="grid grid-cols-[1.5rem_1fr_auto] border-t border-storm-violet/30 py-2 text-lg"
              >
                <span className="text-storm-violet">{idx + 1}</span>
                <strong>{rec.initials}</strong>
                <span>{rec.score.toLocaleString()}</span>
              </li>
            ))}
          </ol>
          {personalBest && personalBest.totalRuns > 0 && (
            <p className="mt-2 border-t border-storm-violet/30 pt-3 text-base text-storm-paper/80">
              Longest run today {Math.floor(personalBest.longestSurvivalMs / 1000)}s
            </p>
          )}
        </div>
      )}
    </section>
  );
}
