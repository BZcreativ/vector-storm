import type { ConceptId, PerfMode, ViewId } from './palette';
import { CONCEPT_LABELS } from './palette';

export interface PerfSnapshot {
  fps: number;
  avgMs: number;
  p99Ms: number;
  drawCalls: number;
  triangles: number;
  geometries: number;
  perfMode: PerfMode;
}

interface InstrumentHudProps {
  concept: ConceptId;
  view: ViewId;
  escalation: number;
  perfMode: PerfMode;
  perf: PerfSnapshot;
}

const HEATMAP_SAMPLE = [
  0.12, 0.18, 0.14, 0.22, 0.08,
  0.16, 0.36, 0.64, 0.34, 0.14,
  0.22, 0.72, 0.96, 0.48, 0.20,
  0.18, 0.44, 0.58, 0.30, 0.12,
  0.10, 0.16, 0.24, 0.18, 0.09,
];

const VIEW_BADGE: Record<ViewId, string> = {
  empty: 'CAL // EMPTY ARENA',
  player: 'ENTITY // PHASE MOTION',
  sweep: 'HAZARD // SWEEP + TELEGRAPH',
  pulse: 'HAZARD // PRESSURE MEMBRANE',
  crossfire: 'HAZARD // INTERSECTING PLANES',
  escalation: 'STORM // ESCALATION SEQUENCE',
};

export function InstrumentHud({
  concept,
  view,
  escalation,
  perfMode,
  perf,
}: InstrumentHudProps) {
  const showGameplayHud = view !== 'empty';
  const meta = CONCEPT_LABELS[concept];
  const remainingSec = view === 'escalation' ? Math.max(4.0, 22.0 - escalation * 16.0) : 42.6;
  const instPct = Math.round(escalation * 100);

  return (
    <div className="pointer-events-none fixed inset-0 select-none font-mono text-[#E8E3D8]">
      {/* Precision Outer Instrument Hairlines */}
      <div className="absolute inset-4 border border-[#E8E3D8]/12" />
      <div className="absolute left-4 top-4 h-4 w-4 border-l-2 border-t-2 border-[#E8E3D8]/75" />
      <div className="absolute right-4 top-4 h-4 w-4 border-r-2 border-t-2 border-[#E8E3D8]/75" />
      <div className="absolute bottom-4 left-4 h-4 w-4 border-b-2 border-l-2 border-[#E8E3D8]/75" />
      <div className="absolute bottom-4 right-4 h-4 w-4 border-b-2 border-r-2 border-[#E8E3D8]/75" />

      {/* Top Left: Concept Identifier & Calibration Datum */}
      <div className="absolute left-7 top-6 flex flex-col gap-0.5 border border-[#E8E3D8]/20 bg-[#11151B]/82 px-3 py-1.5 backdrop-blur-sm">
        <div className="flex items-center gap-2 text-[10px] tracking-[0.24em] text-[#A99BCB]">
          <span>STORM LOOM // EXPLORATION {meta.code}</span>
          <span className="text-[#E8E3D8]/40">|</span>
          <span>{VIEW_BADGE[view]}</span>
        </div>
        <div className="text-xs font-semibold tracking-[0.18em] text-[#E8E3D8]">
          {meta.title}
        </div>
      </div>

      {/* Top Center & Right: Precision Measurement Readout (hidden on empty arena baseline) */}
      {showGameplayHud && (
        <>
          <div className="absolute left-1/2 top-5 -translate-x-1/2 flex flex-col items-center border border-[#E8E3D8]/20 bg-[#11151B]/82 px-5 py-1.5 backdrop-blur-sm">
            <div className="flex items-center gap-3 text-[10px] tracking-[0.28em] text-[#E8E3D8]/70">
              <span>{view === 'escalation' ? 'OVERDRIVE WINDOW' : 'SURVIVAL WINDOW'}</span>
              <span className="h-[1px] w-6 bg-[#E8E3D8]/35" />
              <span className={instPct >= 65 ? 'text-[#FF654E]' : 'text-[#E9B85C]'}>
                INSTABILITY {instPct}%
              </span>
            </div>
            <div className="mt-0.5 text-4xl font-bold tabular-nums tracking-[0.06em] text-[#E8E3D8]">
              {remainingSec.toFixed(1)}
              <span className="ml-1 text-base font-normal text-[#E8E3D8]/60">s</span>
            </div>
            <div className="mt-1 h-[2px] w-44 bg-[#E8E3D8]/15">
              <div
                className="h-full transition-none"
                style={{
                  width: `${Math.min(100, Math.max(8, instPct))}%`,
                  backgroundColor: instPct >= 65 ? '#FF654E' : '#E9B85C',
                }}
              />
            </div>
          </div>

          <div className="absolute right-7 top-6 flex items-start gap-7 border border-[#E8E3D8]/20 bg-[#11151B]/82 px-4 py-1.5 text-right backdrop-blur-sm">
            <div>
              <div className="text-[10px] tracking-[0.22em] text-[#E8E3D8]/55">CLUTCH MULT</div>
              <div className="text-xl font-bold tabular-nums text-[#D4F36A]">3.40x</div>
            </div>
            <div>
              <div className="text-[10px] tracking-[0.22em] text-[#E8E3D8]/55">SCORE INDEX</div>
              <div className="text-2xl font-bold tabular-nums text-[#E8E3D8]">14,820</div>
            </div>
            <div>
              <div className="text-[10px] tracking-[0.22em] text-[#E8E3D8]/55">SHIELDS</div>
              <div className="mt-1.5 flex items-center justify-end gap-1.5">
                <span className="h-2.5 w-5 bg-[#D4F36A]" />
                <span className="h-2.5 w-5 bg-[#D4F36A]" />
                <span className="h-2.5 w-5 border border-[#E8E3D8]/45 bg-[#A99BCB]/50" />
              </div>
            </div>
          </div>

          {/* Bottom Right: Compact 5x5 AI Director Threat Caliper */}
          <div className="absolute bottom-7 right-7 flex items-end gap-3 border border-[#E8E3D8]/20 bg-[#11151B]/78 px-3 py-2.5 backdrop-blur-sm">
            <div className="flex flex-col gap-1 text-right">
              <div className="text-[9px] tracking-[0.24em] text-[#A99BCB]">AI DIRECTOR // 10 Hz</div>
              <div className="text-[11px] font-semibold tracking-[0.14em] text-[#E8E3D8]">
                {view === 'escalation' ? 'COUNTER: CROSSFIRE' : 'PATTERN: CENTER'}
              </div>
              <div className="text-[10px] tabular-nums text-[#E9B85C]">
                PHASE DASH READY
              </div>
            </div>
            <div className="grid grid-cols-5 gap-0.5 border border-[#E8E3D8]/20 p-1">
              {HEATMAP_SAMPLE.map((v, idx) => (
                <div
                  key={idx}
                  className="h-2.5 w-2.5"
                  style={{
                    backgroundColor:
                      v > 0.78
                        ? '#FF654E'
                        : v > 0.5
                          ? '#E9B85C'
                          : v > 0.28
                            ? '#A99BCB'
                            : 'rgba(232,227,216,0.12)',
                  }}
                />
              ))}
            </div>
          </div>
        </>
      )}

      {/* Bottom Left: Live WebGL Telemetry Caliper */}
      <div className="absolute bottom-7 left-7 border border-[#E8E3D8]/20 bg-[#11151B]/80 px-3 py-2 text-[10px] tracking-[0.14em] backdrop-blur-sm">
        <div className="flex items-center gap-3">
          <span className="text-[#D4F36A] font-semibold">{perf.fps.toFixed(1)} FPS</span>
          <span className="text-[#E8E3D8]/70">{perf.avgMs.toFixed(2)} ms avg</span>
          <span className="text-[#E8E3D8]/70">p99 {perf.p99Ms.toFixed(2)} ms</span>
        </div>
        <div className="mt-0.5 flex items-center gap-3 text-[#E8E3D8]/60">
          <span>DRAWS {perf.drawCalls}</span>
          <span>TRIS {(perf.triangles / 1000).toFixed(1)}k</span>
          <span className={perfMode === 'perf' ? 'text-[#D4F36A]' : 'text-[#A99BCB]'}>
            MODE {perfMode.toUpperCase()}
          </span>
        </div>
      </div>
    </div>
  );
}
