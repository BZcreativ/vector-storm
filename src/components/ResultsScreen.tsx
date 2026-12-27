import { useEffect, useState } from 'react';
import { isAllowedInitials } from '../utils/profanityFilter';
import type { ScoutReport } from '../engine/ScoutReport';
import type { ScoreRecord } from '../utils/leaderboardStore';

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
      className="mx-auto w-full max-w-4xl rounded-2xl border border-slate-800 bg-[#0A1226]/95 p-6 text-slate-100 shadow-2xl"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-4 border-b border-slate-800 pb-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.25em] text-cyan-400">
            Scout Report
          </p>
          <h2
            className={`text-3xl font-black tracking-wide ${
              report.cleared ? 'text-cyan-300' : 'text-amber-400'
            }`}
          >
            {report.headline}
          </h2>
        </div>
        <div className="text-right">
          <div className="font-mono text-4xl font-black text-white">
            {report.score.toLocaleString()}
          </div>
          <div className="text-xs font-mono uppercase tracking-wider text-slate-400">
            Today&apos;s Rank #{rank}
          </div>
        </div>
      </div>

      <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3">
        <div className="rounded-lg border border-slate-800 bg-[#060B19] p-3">
          <div className="text-[11px] uppercase tracking-wider text-slate-400">Grazes / Peak Clutch</div>
          <div className="font-mono text-lg font-bold text-cyan-300">
            {report.grazes} · {report.peakMultiplier.toFixed(2)}x
          </div>
        </div>
        <div className="rounded-lg border border-slate-800 bg-[#060B19] p-3">
          <div className="text-[11px] uppercase tracking-wider text-slate-400">Phase-Throughs</div>
          <div className="font-mono text-lg font-bold text-white">{report.phaseThroughs}</div>
        </div>
        <div className="rounded-lg border border-slate-800 bg-[#060B19] p-3">
          <div className="text-[11px] uppercase tracking-wider text-slate-400">Closest Call</div>
          <div className="font-mono text-lg font-bold text-amber-300">
            {report.closestCallU !== null ? `${report.closestCallU} u` : '—'}
          </div>
        </div>
        <div className="rounded-lg border border-slate-800 bg-[#060B19] p-3">
          <div className="text-[11px] uppercase tracking-wider text-slate-400">Avg Dodge Lead</div>
          <div className="font-mono text-lg font-bold text-white">
            {report.avgDodgeLeadMs !== null ? `${report.avgDodgeLeadMs} ms` : '—'}
          </div>
        </div>
        <div className="rounded-lg border border-slate-800 bg-[#060B19] p-3">
          <div className="text-[11px] uppercase tracking-wider text-slate-400">Arena Coverage</div>
          <div className="font-mono text-lg font-bold text-white">{report.arenaCoveragePct}%</div>
        </div>
        <div className="rounded-lg border border-slate-800 bg-[#060B19] p-3">
          <div className="text-[11px] uppercase tracking-wider text-slate-400">AI Scout Read</div>
          <div className="font-mono text-sm font-bold text-pink-400">{report.scoutRead}</div>
          <div className="font-mono text-[11px] text-slate-400">
            Adaptations Survived: {report.adaptationsSurvived} / {report.adaptationsTriggered}
          </div>
        </div>
      </div>

      {initialsOpen && qualifiesTopTen && (
        <div className="mt-5 rounded-xl border border-cyan-500/40 bg-cyan-500/10 p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold uppercase tracking-wider text-cyan-300">
                Top 10 Today — Enter Initials
              </h3>
              <p className="text-xs text-slate-300">
                Type A–Z / 0–9 or use Arrow keys. Press Enter to save, Esc to skip.
              </p>
            </div>
            <div className="flex items-center gap-2">
              {slots.map((ch, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => setCursor(idx)}
                  className={`h-12 w-12 rounded-lg border font-mono text-2xl font-black ${
                    cursor === idx
                      ? 'border-cyan-300 bg-[#060B19] text-cyan-300 ring-2 ring-cyan-400/50'
                      : 'border-slate-700 bg-[#060B19] text-white'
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
                className="ml-2 rounded-lg bg-cyan-400 px-4 py-2.5 text-sm font-black text-slate-950 hover:bg-cyan-300"
              >
                SAVE
              </button>
            </div>
          </div>
          {rejectedMsg && <p className="mt-2 text-xs font-semibold text-amber-300">{rejectedMsg}</p>}
        </div>
      )}

      {topScores.length > 0 && (
        <div className="mt-5">
          <h3 className="mb-2 text-xs font-semibold uppercase tracking-[0.18em] text-slate-400">
            Today&apos;s Top Scores
          </h3>
          <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
            {topScores.slice(0, 6).map((rec, idx) => (
              <div
                key={`${rec.initials}-${rec.timestamp}`}
                className="flex items-center justify-between rounded-lg border border-slate-800/90 bg-[#060B19] px-3 py-1.5 font-mono text-xs"
              >
                <span className="text-slate-300">
                  #{idx + 1} <strong className="text-cyan-300">{rec.initials}</strong> · {rec.scoutRead}
                </span>
                <span className="font-bold text-white">{rec.score.toLocaleString()}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="mt-6 flex flex-wrap items-center justify-end gap-3">
        <button
          type="button"
          onClick={onTitle}
          className="rounded-lg border border-slate-700 px-4 py-2 text-sm font-semibold text-slate-200 hover:bg-slate-800"
        >
          MAIN MENU
        </button>
        <button
          type="button"
          onClick={onRetry}
          className="rounded-lg bg-cyan-400 px-5 py-2 text-sm font-black uppercase tracking-wider text-slate-950 hover:bg-cyan-300"
        >
          RETRY (R)
        </button>
      </div>
    </section>
  );
}
