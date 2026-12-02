import { useEffect, useState } from 'react';
import type { PerfMonitor, PerfSnapshot } from '../utils/perfMonitor';

const BADGE: Record<PerfSnapshot['soakStatus'], string> = {
  WARMING: 'bg-amber-500/20 text-amber-300',
  PASS: 'bg-emerald-500/20 text-emerald-300',
  FAIL: 'bg-rose-500/30 text-rose-300',
};

function mmss(sec: number): string {
  const s = Math.floor(sec);
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

export function PerfOverlay({ monitor }: { monitor: PerfMonitor }) {
  const [snap, setSnap] = useState<PerfSnapshot>(() => monitor.getSnapshot());

  useEffect(() => {
    const id = window.setInterval(() => setSnap(monitor.getSnapshot()), 500);
    return () => window.clearInterval(id);
  }, [monitor]);

  const heap =
    snap.currentHeapMB === null
      ? 'n/a'
      : `${snap.currentHeapMB.toFixed(1)} MB${snap.heapGrowthPct === null ? '' : ` / ${snap.heapGrowthPct >= 0 ? '+' : ''}${snap.heapGrowthPct.toFixed(1)}%`}`;

  return (
    <aside
      aria-label="Performance monitor"
      className="pointer-events-none fixed bottom-2 left-2 z-50 rounded-lg border border-slate-700 bg-[#060B19]/90 px-3 py-2 font-mono text-[11px] leading-5 text-slate-200"
    >
      <div className="flex items-center justify-between gap-4">
        <span className="font-bold tracking-widest text-cyan-400">PERF</span>
        <span className={`rounded px-1.5 font-bold ${BADGE[snap.soakStatus]}`}>{snap.soakStatus}</span>
      </div>
      <div>FPS {snap.fps.toFixed(1)}</div>
      <div>p99 {snap.p99FrameMs.toFixed(1)} ms</div>
      <div>Heap {heap}</div>
      <div>Soak {mmss(snap.elapsedSec)}</div>
    </aside>
  );
}
