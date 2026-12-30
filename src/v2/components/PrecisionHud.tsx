import type {HudSnapshot} from '../../components/AiBrainHud';
import {type ArenaShapeId, getArenaShapeMeta} from '../../engine/ArenaShape';
import type {SceneRenderStats} from '../runtime/StormLoomScene';
import {computeStormEscalation, type QualityMode} from '../runtime/v2Flags';

interface PrecisionHudProps {
  hud: HudSnapshot;
  qualityMode: QualityMode;
  muted: boolean;
  kiosk: boolean;
  perfEnabled: boolean;
  renderStats: SceneRenderStats;
  arenaShape?: ArenaShapeId;
  onToggleQuality: () => void;
  onToggleMute: () => void;
  onRestart: () => void;
  onPause?: () => void;
}

export function PrecisionHud({
  hud,
  qualityMode,
  muted,
  kiosk,
  perfEnabled,
  renderStats,
  arenaShape = 'square',
  onToggleQuality,
  onToggleMute,
  onRestart,
  onPause,
}: PrecisionHudProps) {
  const remainingSec = Math.max(0, 60 - hud.runTimeMs / 1000);
  const instabilityPct = Math.round(computeStormEscalation(hud.runTimeMs, hud.phase) * 100);
  const maxHeat = Math.max(0.25, ...hud.heatmap);
  const dashReady = hud.dashCooldownMs <= 0;
  const arenaMeta = getArenaShapeMeta(arenaShape);
  const headerLabel = arenaShape === 'square' ? 'THE SPATIAL INSTRUMENT' : `${arenaMeta.code} ${arenaMeta.name}`;

  return (
    <div className="pointer-events-none fixed inset-0 z-10 select-none font-mono text-[#E8E3D8]">
      {/* Outer Precision Frame Hairlines */}
      <div className="absolute inset-4 border border-[#E8E3D8]/12" />
      <div className="absolute left-4 top-4 h-4 w-4 border-l-2 border-t-2 border-[#E8E3D8]/75" />
      <div className="absolute right-4 top-4 h-4 w-4 border-r-2 border-t-2 border-[#E8E3D8]/75" />
      <div className="absolute bottom-4 left-4 h-4 w-4 border-b-2 border-l-2 border-[#E8E3D8]/75" />
      <div className="absolute bottom-4 right-4 h-4 w-4 border-b-2 border-r-2 border-[#E8E3D8]/75" />

      {/* Top Left: Title & Controls Pill */}
      <div className="pointer-events-auto absolute left-7 top-6 flex flex-col gap-1.5 border border-[#E8E3D8]/22 bg-[#11151B]/85 px-3.5 py-2">
        <div className="flex items-center gap-2 text-[10px] tracking-[0.24em] text-[#A99BCB]">
          <span className="font-bold text-[#E8E3D8]">VECTOR STORM</span>
          <span>// {headerLabel}</span>
          {kiosk && (
            <span className="border border-[#E8E3D8]/30 px-1.5 py-0.5 text-[9px] text-[#E8E3D8]">
              KIOSK
            </span>
          )}
        </div>
        <div className="flex items-center gap-2 text-[10px]">
          <button
            type="button"
            onClick={event => {
              onRestart();
              event.currentTarget.blur();
            }}
            className="border border-[#E8E3D8]/30 px-2 py-0.5 text-[#E8E3D8]/85 hover:bg-[#E8E3D8]/10"
          >
            RESTART (R)
          </button>
          {onPause && (
            <button
              type="button"
              onClick={event => {
                onPause();
                event.currentTarget.blur();
              }}
              className="border border-[#E8E3D8]/30 px-2 py-0.5 text-[#E8E3D8]/85 hover:bg-[#E8E3D8]/10"
            >
              PAUSE (P)
            </button>
          )}
          <button
            type="button"
            onClick={event => {
              onToggleMute();
              event.currentTarget.blur();
            }}
            aria-label="Toggle Mute"
            className="border border-[#E8E3D8]/30 px-2 py-0.5 text-[#E8E3D8]/85 hover:bg-[#E8E3D8]/10"
          >
            {muted ? 'UNMUTE (M)' : 'MUTE (M)'}
          </button>
          <button
            type="button"
            onClick={event => {
              onToggleQuality();
              event.currentTarget.blur();
            }}
            className="border border-[#A99BCB]/45 px-2 py-0.5 text-[#A99BCB] hover:bg-[#A99BCB]/15"
          >
            {qualityMode === 'full' ? 'QUALITY: FULL' : 'QUALITY: PERF'}
          </button>
        </div>
      </div>

      {/* Top Center: Large Readable Survival Window Countdown + Phase */}
      <div className="absolute left-1/2 top-5 -translate-x-1/2 flex flex-col items-center border border-[#E8E3D8]/22 bg-[#11151B]/85 px-5 py-1.5">
        <div className="flex items-center gap-3 text-[10px] tracking-[0.26em] text-[#E8E3D8]/70">
          <span>{hud.phase}</span>
          <span className="h-[1px] w-5 bg-[#E8E3D8]/35" />
          <span className={instabilityPct >= 65 ? 'text-[#FF654E]' : 'text-[#E9B85C]'}>
            INSTABILITY {instabilityPct}%
          </span>
        </div>
        <div className="mt-0.5 text-4xl font-bold tabular-nums tracking-[0.06em] text-[#E8E3D8]">
          {remainingSec.toFixed(1)}
          <span className="ml-1 text-base font-normal text-[#E8E3D8]/60">s</span>
        </div>
        <div className="mt-1 h-[2px] w-44 bg-[#E8E3D8]/15">
          <div
            className="h-full"
            style={{
              width: `${Math.max(4, (1 - remainingSec / 60) * 100)}%`,
              backgroundColor: hud.phase === 'OVERDRIVE' ? '#FF654E' : '#E9B85C',
            }}
          />
        </div>
      </div>

      {/* Top Right: Score, Clutch, Shields, Dash */}
      <div className="absolute right-7 top-6 flex items-start gap-6 border border-[#E8E3D8]/22 bg-[#11151B]/85 px-4 py-2 text-right">
        <div>
          <div className="text-[10px] tracking-[0.22em] text-[#E8E3D8]/55">CLUTCH</div>
          <div className="text-xl font-bold tabular-nums text-[#D4F36A]">
            {hud.multiplier.toFixed(2)}x
          </div>
        </div>
        <div>
          <div className="text-[10px] tracking-[0.22em] text-[#E8E3D8]/55">SCORE</div>
          <div className="text-2xl font-bold tabular-nums text-[#E8E3D8]">
            {Math.round(hud.score).toLocaleString()}
          </div>
        </div>
        <div>
          <div className="text-[10px] tracking-[0.22em] text-[#E8E3D8]/55">SHIELDS</div>
          <div
            className="mt-1.5 flex items-center justify-end gap-1.5"
            aria-label={`Shields: ${hud.shields} of 3`}
          >
            {[0, 1, 2].map(i => (
              <span
                key={i}
                className={`h-2.5 w-4 ${
                  i < hud.shields
                    ? hud.shieldFlash
                      ? 'bg-[#FF654E]'
                      : 'bg-[#D4F36A]'
                    : 'border border-[#E8E3D8]/35 bg-transparent'
                }`}
              />
            ))}
          </div>
          <div className={`mt-1 text-[9px] tracking-[0.18em] ${dashReady ? 'text-[#D4F36A]' : 'text-[#E9B85C]'}`}>
            {dashReady ? 'DASH READY' : `DASH ${(hud.dashCooldownMs / 1000).toFixed(1)}s`}
          </div>
        </div>
      </div>

      {/* Bottom Right: Compact 5x5 AI Director Threat Caliper */}
      <div className="absolute bottom-7 right-7 flex items-end gap-3 border border-[#E8E3D8]/22 bg-[#11151B]/85 px-3 py-2.5">
        <div className="flex flex-col gap-0.5 text-right">
          <div className="text-[9px] tracking-[0.24em] text-[#A99BCB]">
            AI DIRECTOR // ADAPTS {hud.adaptationsTriggered}
          </div>
          <div className="text-[11px] font-semibold tracking-[0.14em] text-[#E8E3D8]">
            {hud.callout ? hud.callout.label : hud.phase === 'WARMUP' ? 'OBSERVING HABITS' : 'SCANNING PATTERNS'}
          </div>
          <div className="text-[9px] tracking-[0.16em] text-[#E8E3D8]/60">
            MOVE: WASD · DASH: SPACE / CLICK
          </div>
        </div>
        <div className="grid grid-cols-5 gap-0.5 border border-[#E8E3D8]/20 p-1">
          {hud.heatmap.map((value, idx) => {
            const norm = Math.min(1, value / maxHeat);
            const targeted = hud.callout?.targetCells.includes(idx) ?? false;
            return (
              <div
                key={idx}
                className="h-2.5 w-2.5"
                style={{
                  backgroundColor: targeted
                    ? '#FF654E'
                    : norm > 0.68
                      ? '#E9B85C'
                      : norm > 0.25
                        ? '#A99BCB'
                        : 'rgba(232,227,216,0.12)',
                }}
              />
            );
          })}
        </div>
      </div>

      {/* Bottom Left (when ?perf=1): offset beside PerfOverlay so zero overlap */}
      {perfEnabled && (
        <div className="absolute bottom-3 left-44 border border-[#E8E3D8]/20 bg-[#11151B]/85 px-3 py-1.5 text-[10px] tracking-[0.14em] text-[#E8E3D8]/75">
          <span>DRAWS {renderStats.drawCalls}</span>
          <span className="mx-2 text-[#E8E3D8]/30">|</span>
          <span>TRIS {(renderStats.triangles / 1000).toFixed(1)}k</span>
          <span className="mx-2 text-[#E8E3D8]/30">|</span>
          <span className="text-[#D4F36A]">{qualityMode.toUpperCase()}</span>
        </div>
      )}

      {/* Attract Mode Banner */}
      {hud.isAttract && (
        <div className="absolute bottom-8 left-1/2 -translate-x-1/2 border border-[#D4F36A]/55 bg-[#11151B]/90 px-5 py-2 text-xs font-bold tracking-[0.22em] text-[#D4F36A]">
          ATTRACT DEMO — PRESS ANY KEY OR CLICK TO PLAY
        </div>
      )}
    </div>
  );
}
