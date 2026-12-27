import { useEffect, useState } from 'react';
import { isAllowedInitials } from '../utils/profanityFilter';
import type { ScoutReport } from '../engine/ScoutReport';
import type { ScoreRecord } from '../utils/leaderboardStore';
import { buildCoachingLine, computeRunBadges } from '../engine/Coaching';
import type { RunBadge } from '../engine/Coaching';
import type { PersonalBestRecord } from '../utils/personalBestStore';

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
}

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
}: ResultsScreenProps) {
  const [slots, setSlots] = useState<[string, string, string]>(['A', 'A', 'A']);
  const [cursor, setCursor] = useState(0);
  const [rejectedMsg, setRejectedMsg] = useState<string | null>(null);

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
        const tag = slots.join('');
        if (!isAllowedInitials(tag)) {
          setSlots(['A', 'A', 'A']);
          setCursor(0);
          setRejectedMsg('Tag blocked by booth filter — pick another 3 characters.');
          return;
        }
        onSaveInitials(tag);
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

  return (
    <section
      aria-label="Scout Report Results"
      className="mx-auto w-full max-w-4xl border border-[#A99BCB]/40 bg-[#11151B]/95 p-6 text-[#E8E3D8] tabular-nums"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-4 border-b border-[#A99BCB]/30 pb-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.25em] text-[#A99BCB]">
            Spatial Instrument / Scout Report
          </p>
          <h2
            className={`text-3xl font-black tracking-wide ${
              report.cleared ? 'text-[#D4F36A]' : 'text-[#FF654E]'
            }`}
          >
            {report.headline}
          </h2>
        </div>
        <div className="text-right">
          <div className="font-mono text-4xl font-black text-[#E8E3D8]">
            {report.score.toLocaleString()}
          </div>
          <div className="text-xs font-mono uppercase tracking-wider text-[#E8E3D8]/70">
            Today&apos;s Rank #{rank}
          </div>
        </div>
      </div>

      {badges.length > 0 && (
        <ul aria-label="Run badges" className="mt-4 flex flex-wrap gap-2">
          {badges.map(badge => (
            <li key={badge} className={`border px-2 py-1 font-mono text-xs font-bold ${badge === 'NEW PERSONAL BEST' ? 'border-[#D4F36A] text-[#D4F36A]' : 'border-[#E9B85C]/50 text-[#E9B85C]'}`}>
              {badge}
            </li>
          ))}
        </ul>
      )}
      {personalBest && personalBest.totalRuns > 0 && (
        <p className="mt-3 font-mono text-sm text-[#D4F36A]">
          TODAY / PB {personalBest.bestScore.toLocaleString()} PTS · LONGEST {Math.floor(personalBest.longestSurvivalMs / 1000)}s
        </p>
      )}

      <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3">
        <div className="border border-[#A99BCB]/25 p-3">
          <div className="text-[11px] uppercase tracking-wider text-[#E8E3D8]/70">Grazes / Peak Clutch</div>
          <div className="font-mono text-lg font-bold text-[#E9B85C]">
            {report.grazes} · {report.peakMultiplier.toFixed(2)}x
          </div>
        </div>
        <div className="border border-[#A99BCB]/25 p-3">
          <div className="text-[11px] uppercase tracking-wider text-[#E8E3D8]/70">Phase-Throughs</div>
          <div className="font-mono text-lg font-bold text-[#D4F36A]">{report.phaseThroughs}</div>
        </div>
        <div className="border border-[#A99BCB]/25 p-3">
          <div className="text-[11px] uppercase tracking-wider text-[#E8E3D8]/70">Closest Call</div>
          <div className="font-mono text-lg font-bold text-[#E9B85C]">
            {report.closestCallU !== null ? `${report.closestCallU} u` : '—'}
          </div>
        </div>
        <div className="border border-[#A99BCB]/25 p-3">
          <div className="text-[11px] uppercase tracking-wider text-[#E8E3D8]/70">Avg Dodge Lead</div>
          <div className="font-mono text-lg font-bold text-[#E8E3D8]">
            {report.avgDodgeLeadMs !== null ? `${report.avgDodgeLeadMs} ms` : '—'}
          </div>
        </div>
        <div className="border border-[#A99BCB]/25 p-3">
          <div className="text-[11px] uppercase tracking-wider text-[#E8E3D8]/70">Arena Coverage</div>
          <div className="font-mono text-lg font-bold text-[#E8E3D8]">{report.arenaCoveragePct}%</div>
        </div>
        <div className="border border-[#A99BCB]/25 p-3">
          <div className="text-[11px] uppercase tracking-wider text-[#E8E3D8]/70">AI Scout Read</div>
          <div className="font-mono text-sm font-bold text-[#A99BCB]">{report.scoutRead}</div>
          <div className="font-mono text-[11px] text-[#E8E3D8]/70">
            Adaptations Survived: {report.adaptationsSurvived} / {report.adaptationsTriggered}
          </div>
        </div>
      </div>

      {initialsOpen && qualifiesTopTen && (
        <div className="mt-5 border border-[#D4F36A]/40 bg-[#D4F36A]/5 p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold uppercase tracking-wider text-[#D4F36A]">
                Top 10 Today — Enter Initials
              </h3>
              <p className="text-xs text-[#E8E3D8]">
                Type A–Z / 0–9 or use Arrow keys. Press Enter to save, Esc to skip.
              </p>
            </div>
            <div className="flex items-center gap-2">
              {slots.map((ch, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => setCursor(idx)}
                  className={`h-12 w-12 border font-mono text-2xl font-black ${
                    cursor === idx
                      ? 'border-[#D4F36A] bg-[#11151B] text-[#D4F36A] ring-2 ring-[#D4F36A]/50'
                      : 'border-[#A99BCB]/40 bg-[#11151B] text-[#E8E3D8]'
                  }`}
                >
                  {ch}
                </button>
              ))}
              <button
                type="button"
                onClick={() => {
                  const tag = slots.join('');
                  if (!isAllowedInitials(tag)) {
                    setSlots(['A', 'A', 'A']);
                    setCursor(0);
                    setRejectedMsg('Tag blocked by booth filter — pick another 3 characters.');
                    return;
                  }
                  onSaveInitials(tag);
                }}
                className="ml-2 bg-[#D4F36A] px-4 py-2.5 text-sm font-black text-[#11151B] hover:bg-[#E8E3D8]"
              >
                SAVE
              </button>
            </div>
          </div>
          {rejectedMsg && <p className="mt-2 text-xs font-semibold text-[#E9B85C]">{rejectedMsg}</p>}
        </div>
      )}

      {topScores.length > 0 && (
        <div className="mt-5">
          <h3 className="mb-2 text-xs font-semibold uppercase tracking-[0.18em] text-[#E8E3D8]/70">
            Today&apos;s Top Scores
          </h3>
          <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
            {topScores.slice(0, 6).map((rec, idx) => (
              <div
                key={`${rec.initials}-${rec.timestamp}`}
                className="flex items-center justify-between border-b border-[#A99BCB]/25 px-3 py-1.5 font-mono text-xs"
              >
                <span className="text-[#E8E3D8]/80">
                  #{idx + 1} <strong className="text-[#D4F36A]">{rec.initials}</strong> · {rec.scoutRead}
                </span>
                <span className="font-bold text-[#E8E3D8]">{rec.score.toLocaleString()}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="mt-6 border-l-2 border-[#E9B85C] bg-[#E9B85C]/5 px-4 py-3">
        <h3 className="font-mono text-xs font-bold uppercase tracking-widest text-[#E9B85C]">Next Run Opportunity</h3>
        <p className="mt-2 text-lg font-semibold leading-snug text-[#E8E3D8]">{coachingLine ?? buildCoachingLine(report, null)}</p>
      </div>
      <div className="mt-4 flex flex-wrap items-center justify-end gap-3">
        <button
          type="button"
          onClick={onTitle}
          className="border border-[#A99BCB]/40 px-4 py-3 text-sm font-semibold text-[#E8E3D8] hover:bg-[#A99BCB]/10"
        >
          MAIN MENU
        </button>
        <button
          type="button"
          onClick={onRetry}
          className="bg-[#D4F36A] px-6 py-3 text-2xl font-black uppercase tracking-wider text-[#11151B] hover:bg-[#E8E3D8]"
        >
          RETRY (R)
        </button>
      </div>
    </section>
  );
}
