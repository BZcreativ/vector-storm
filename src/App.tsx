import {type RefObject, useCallback, useEffect, useRef, useState} from 'react';
import {Arena3DCanvas} from './v2/components/Arena3DCanvas';
import {PrecisionHud} from './v2/components/PrecisionHud';
import type {SceneRenderStats} from './v2/runtime/StormLoomScene';
import {parseQualityMode, parseRendererMode, type QualityMode, type RendererMode} from './v2/runtime/v2Flags';
import {AiBrainHud, type HudSnapshot} from './components/AiBrainHud';
import {ArenaCanvas, buildHudSnapshot} from './components/ArenaCanvas';
import {Leaderboard} from './components/Leaderboard';
import {PerfOverlay} from './components/PerfOverlay';
import {ResultsScreen} from './components/ResultsScreen';
import {TitleScreen} from './components/TitleScreen';
import {type ArenaShapeId, parseArenaShape} from './engine/ArenaShape';
import {buildCoachingLine, computeRunBadges, type RunBadge} from './engine/Coaching';
import {buildScoutReport, type ScoutReport} from './engine/ScoutReport';
import {
  clearPersonalBest,
  loadPersonalBest,
  type PersonalBestRecord,
  recordPersonalBest,
} from './utils/personalBestStore';
import {
  advanceSessionTimers,
  createSessionState,
  markSessionResultsInput,
  markSessionRunInput,
  parseKioskFlag,
  parsePerfFlag,
  pauseSessionOnBlur,
  requestKioskFullscreenIfNeeded,
  resolveGlobalKeyAction,
  resolveInitialReducedFlash,
  resumeSessionOnFocus,
  returnToTitle,
  startAttractDemo,
  startSessionRun,
} from './engine/SessionController';
import {createSimulation, getAvailableWaveProfiles, type Simulation} from './engine/Simulation';
import {type AudioSynth, createAudioSynth} from './render/AudioSynth';
import {createPerfMonitor, type PerfMonitor} from './utils/perfMonitor';
import {type BoothChannelAdapter, type BoothRoute, createBoothChannel, getBoothRoute} from './utils/boothChannel';
import {
  clearTodayScores,
  exportScoresToCsv,
  getDailyRank,
  getDailyScores,
  LEADERBOARD_STORAGE_KEY,
  qualifiesForDailyTopTen,
  saveScore,
  type ScoreRecord,
} from './utils/leaderboardStore';

const PROFILES = getAvailableWaveProfiles();

function getInitialReducedFlash(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) {
    return false;
  }
  return resolveInitialReducedFlash(q => window.matchMedia(q));
}

function downloadCsv(filename: string, csvText: string): void {
  const blob = new Blob([csvText], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export default function App() {
  const [route, setRoute] = useState<BoothRoute>(() =>
    typeof window !== 'undefined' ? getBoothRoute(window.location.hash) : 'game',
  );
  const kiosk = typeof window !== 'undefined' ? parseKioskFlag(window.location.search) : false;
  const [perfMonitor] = useState<PerfMonitor | null>(() =>
    typeof window !== 'undefined' && parsePerfFlag(window.location.search) ? createPerfMonitor() : null,
  );
  const [rendererMode, setRendererMode] = useState<RendererMode>(() =>
    typeof window !== 'undefined' ? parseRendererMode(window.location.search) : '3d',
  );
  const [qualityMode, setQualityMode] = useState<QualityMode>(() =>
    typeof window !== 'undefined' ? parseQualityMode(window.location.search) : 'full',
  );
  const [renderStats, setRenderStats] = useState<SceneRenderStats>({ drawCalls: 0, triangles: 0 });

  const simRef = useRef<Simulation | null>(null);
  if (!simRef.current) {
    simRef.current = createSimulation();
  }
  const simulationRef = simRef as RefObject<Simulation>;
  const sessionRef = useRef(createSessionState(kiosk));
  const seedCounterRef = useRef(1001);
  const audioRef = useRef<AudioSynth | null>(null);
  if (!audioRef.current) {
    audioRef.current = createAudioSynth();
  }
  const channelRef = useRef<BoothChannelAdapter | null>(null);
  if (!channelRef.current) {
    channelRef.current = createBoothChannel();
  }

  const [gameState, setGameState] = useState<Simulation['state']>('TITLE');
  const [hud, setHud] = useState<HudSnapshot>(() => buildHudSnapshot(simulationRef.current));
  const [mouseFollow, setMouseFollow] = useState(false);
  const [reducedFlash, setReducedFlash] = useState(getInitialReducedFlash);
  const [muted, setMuted] = useState(() => audioRef.current?.isMuted() ?? false);
  const [selectedProfileId, setSelectedProfileId] = useState(PROFILES[0]?.id ?? 'opening-tempo');
  const [selectedArenaShape, setSelectedArenaShape] = useState<ArenaShapeId>(() => parseArenaShape(window.location.search));
  const [dailyScores, setDailyScores] = useState<ScoreRecord[]>(() => getDailyScores(new Date()));
  const [personalBest, setPersonalBest] = useState<PersonalBestRecord>(() => loadPersonalBest(new Date()));
  const [scoutReport, setScoutReport] = useState<ScoutReport | null>(null);
  const [coachingLine, setCoachingLine] = useState<string | undefined>(undefined);
  const [runBadges, setRunBadges] = useState<RunBadge[] | undefined>(undefined);
  const [runNonce, setRunNonce] = useState(0);
  const [instantRestart, setInstantRestart] = useState(false);
  const [initialsOpen, setInitialsOpen] = useState(false);
  const [resultRank, setResultRank] = useState(1);
  const [qualifiesTopTen, setQualifiesTopTen] = useState(false);
  const [liveTelemetry, setLiveTelemetry] = useState<HudSnapshot | null>(null);
  const [highScoreBanner, setHighScoreBanner] = useState<ScoreRecord | null>(null);
  const scoreSavedForRunRef = useRef(false);
  const wasAttractRunRef = useRef(false);
  const lastPhaseRef = useRef<Simulation['phase']>('WARMUP');

  const refreshScores = useCallback(() => {
    setDailyScores(getDailyScores(new Date()));
  }, []);

  useEffect(() => {
    const onHash = () => setRoute(getBoothRoute(window.location.hash));
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  useEffect(() => {
    if (route !== 'leaderboard') {
      return;
    }
    const channel = channelRef.current;
    let bannerTimer: number | undefined;
    let liveTimer: number | undefined;
    const unsub = channel?.subscribe(message => {
      if (message.type === 'TELEMETRY') {
        setLiveTelemetry(message.payload);
        window.clearTimeout(liveTimer);
        liveTimer = window.setTimeout(() => setLiveTelemetry(null), 4000);
      } else if (message.type === 'SCORE_SAVED' || message.type === 'NEW_HIGH_SCORE') {
        refreshScores();
        if (message.type === 'NEW_HIGH_SCORE') {
          setHighScoreBanner(message.payload);
          if (bannerTimer) window.clearTimeout(bannerTimer);
          bannerTimer = window.setTimeout(() => setHighScoreBanner(null), 5000);
        }
      }
    });

    const onStorage = (event: StorageEvent) => {
      if (event.key === LEADERBOARD_STORAGE_KEY || event.key === null) {
        refreshScores();
      }
    };

    const onOperatorKey = (event: KeyboardEvent) => {
      if (!event.ctrlKey || !event.shiftKey) {
        return;
      }
      const key = event.key.toUpperCase();
      if (key === 'L') {
        event.preventDefault();
        if (window.confirm("Clear today's leaderboard scores?")) {
          clearTodayScores(new Date());
          clearPersonalBest();
          setPersonalBest(loadPersonalBest(new Date()));
          refreshScores();
        }
      } else if (key === 'E') {
        event.preventDefault();
        const scores = getDailyScores(new Date());
        const csv = exportScoresToCsv(scores);
        const dateSlug = new Date().toISOString().slice(0, 10);
        downloadCsv(`vector-storm-${dateSlug}.csv`, csv);
      }
    };

    window.addEventListener('storage', onStorage);
    window.addEventListener('keydown', onOperatorKey);
    return () => {
      unsub?.();
      if (bannerTimer) window.clearTimeout(bannerTimer);
      window.clearTimeout(liveTimer);
      window.removeEventListener('storage', onStorage);
      window.removeEventListener('keydown', onOperatorKey);
    };
  }, [route, refreshScores]);

  useEffect(() => {
    return () => {
      channelRef.current?.close();
      audioRef.current?.dispose();
    };
  }, []);

  useEffect(() => {
    if (gameState === 'OUTRO') {
      audioRef.current?.setMusic(null);
    } else if (gameState !== 'PLAYING' && gameState !== 'PAUSED') {
      audioRef.current?.setMusic('musicMenu');
    }
  }, [gameState]);

  // Browsers only allow sound after a real input, so any click or key on the title starts the menu music.
  useEffect(() => {
    if (route !== 'game') {
      return;
    }
    audioRef.current?.prefetch();
    const unlock = () => audioRef.current?.unlock();
    const onClick = (event: MouseEvent) => {
      if (event.target instanceof Element && event.target.closest('button, input')) {
        audioRef.current?.playClick();
      }
    };
    window.addEventListener('pointerdown', unlock);
    window.addEventListener('keydown', unlock);
    window.addEventListener('click', onClick);
    return () => {
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
      window.removeEventListener('click', onClick);
    };
  }, [route]);

  const persistCurrentRun = useCallback(
    (initials: string) => {
      if (scoreSavedForRunRef.current || !scoutReport) {
        return;
      }
      scoreSavedForRunRef.current = true;
      const existingTop = getDailyScores(new Date(), undefined, 1)[0]?.score ?? -1;
      const record: ScoreRecord = {
        initials,
        score: scoutReport.score,
        cleared: scoutReport.cleared,
        survivalMs: scoutReport.survivalMs,
        grazes: scoutReport.grazes,
        peakMult: scoutReport.peakMultiplier,
        scoutRead: scoutReport.scoutRead,
        timestamp: Date.now(),
      };
      saveScore(record);
      channelRef.current?.publishScoreSaved(record, record.score > existingTop);
      sessionRef.current.initialsOpen = false;
      setInitialsOpen(false);
      refreshScores();
    },
    [refreshScores, scoutReport],
  );

  const launchRun = useCallback((instant = false) => {
    audioRef.current?.unlock();
    audioRef.current?.setPaused(false);
    if (!instant) {
      audioRef.current?.playIntroThump();
    }
    // Clearing first makes a restart begin the track again.
    audioRef.current?.setMusic(null);
    audioRef.current?.setMusic('musicRun');
    requestKioskFullscreenIfNeeded(sessionRef.current, () => {
      document.documentElement.requestFullscreen?.().catch(() => {});
    });
    seedCounterRef.current += 1;
    scoreSavedForRunRef.current = false;
    wasAttractRunRef.current = false;
    lastPhaseRef.current = 'WARMUP';
    setScoutReport(null);
    setCoachingLine(undefined);
    setRunBadges(undefined);
    setInitialsOpen(false);
    setInstantRestart(instant);
    setRunNonce(n => n + 1);
    startSessionRun(sessionRef.current, simulationRef.current, seedCounterRef.current, {
      spawnWaves: true,
      profileId: selectedProfileId,
      arenaShape: selectedArenaShape,
      enableShouldClassifiers: true,
    });
    setGameState('PLAYING');
    setHud(buildHudSnapshot(simulationRef.current));
  }, [selectedArenaShape, selectedProfileId, simulationRef]);

  const togglePause = useCallback(() => {
    const sim = simulationRef.current;
    const session = sessionRef.current;
    if (sim.state === 'PLAYING') {
      sim.state = 'PAUSED';
      session.manualPause = true;
      session.pausedMs = 0;
      audioRef.current?.setPaused(true);
    } else if (sim.state === 'PAUSED') {
      sim.state = 'PLAYING';
      session.manualPause = false;
      session.pausedMs = 0;
      audioRef.current?.setPaused(false);
    } else {
      return;
    }
    setGameState(sim.state);
  }, [simulationRef]);

  const quitToTitle = useCallback(() => {
    audioRef.current?.setPaused(false);
    wasAttractRunRef.current = false;
    returnToTitle(sessionRef.current, simulationRef.current);
    setGameState('TITLE');
  }, [simulationRef]);

  const handleStateChange = useCallback(
    (nextState: Simulation['state']) => {
      if (nextState === 'ATTRACT') {
        wasAttractRunRef.current = true;
      }
      if (nextState === 'RESULTS' && wasAttractRunRef.current) {
        // Attract demo loops back to TITLE without saving bot scores or opening initials
        wasAttractRunRef.current = false;
        returnToTitle(sessionRef.current, simulationRef.current);
        setGameState('TITLE');
        return;
      }

      setGameState(nextState);
      if (nextState === 'RESULTS') {
        const report = buildScoutReport(simulationRef.current);
        const now = new Date();
        const dailyTop = getDailyScores(now, undefined, 1)[0]?.score ?? null;
        const pbOutcome = recordPersonalBest(report, now);
        const isNewPb =
          pbOutcome.previous.totalRuns > 0 &&
          (pbOutcome.isNewBestScore || pbOutcome.isNewLongestSurvival);
        const qualifies = qualifiesForDailyTopTen(report.score, now);
        const rank = getDailyRank(report.score, now);
        setPersonalBest(pbOutcome.current);
        setCoachingLine(buildCoachingLine(report, pbOutcome.previous, dailyTop));
        setRunBadges(computeRunBadges(report, isNewPb));
        setScoutReport(report);
        setResultRank(rank);
        setQualifiesTopTen(qualifies);
        sessionRef.current.resultsIdleMs = 0;
        sessionRef.current.initialsOpen = qualifies;
        setInitialsOpen(qualifies);
        if (!qualifies) {
          scoreSavedForRunRef.current = false;
        }
        refreshScores();
      }
    },
    [refreshScores, simulationRef],
  );

  useEffect(() => {
    if (route !== 'game') {
      return;
    }
    const interval = window.setInterval(() => {
      const sim = simulationRef.current;
      const prevState = sim.state;
      advanceSessionTimers(
        sessionRef.current,
        sim,
        250,
        () => persistCurrentRun('???'),
        () => {
          seedCounterRef.current += 1;
          wasAttractRunRef.current = true;
          startAttractDemo(sessionRef.current, sim, seedCounterRef.current, selectedProfileId, selectedArenaShape);
          setGameState('ATTRACT');
          setHud(buildHudSnapshot(sim));
        },
      );
      if (sim.state !== prevState) {
        setGameState(sim.state);
        setInitialsOpen(sessionRef.current.initialsOpen);
      }
    }, 250);
    return () => window.clearInterval(interval);
  }, [route, persistCurrentRun, selectedArenaShape, selectedProfileId, simulationRef]);

  useEffect(() => {
    if (route !== 'game') {
      return;
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.repeat) {
        return;
      }
      requestKioskFullscreenIfNeeded(sessionRef.current, () => {
        document.documentElement.requestFullscreen?.().catch(() => {});
      });
      if (simulationRef.current.state === 'TITLE') {
        sessionRef.current.titleIdleMs = 0;
      }
      if (simulationRef.current.state === 'RESULTS') {
        markSessionResultsInput(sessionRef.current);
      }

      const action = resolveGlobalKeyAction(event.key, sessionRef.current, simulationRef.current);
      if (action === 'EXIT_ATTRACT') {
        wasAttractRunRef.current = false;
        returnToTitle(sessionRef.current, simulationRef.current);
        setGameState('TITLE');
        return;
      }
      if (action === 'START_RUN') {
        event.preventDefault();
        launchRun(false);
        return;
      }
      if (action === 'RESTART_RUN') {
        event.preventDefault();
        launchRun(true);
        return;
      }
      if (action === 'TOGGLE_PAUSE') {
        event.preventDefault();
        togglePause();
        return;
      }
      if (action === 'TOGGLE_MUTE') {
        setMuted(m => {
          const next = !m;
          audioRef.current?.setMuted(next);
          return next;
        });
        return;
      }
      if (action === 'SKIP_INITIALS') {
        sessionRef.current.initialsOpen = false;
        setInitialsOpen(false);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [route, launchRun, simulationRef, togglePause]);

  const handleAudioCues = useCallback((sim: Simulation) => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.schedulePulse(sim.runTimeMs, sim.state === 'PLAYING');
    if (sim.cues.graze) audio.playGraze(sim.cues.grazeMultiplier);
    if (sim.cues.phase) audio.playPhaseThrough();
    if (sim.cues.dash) audio.playDash();
    if (sim.cues.dashReady) audio.playDashReady();
    if (sim.cues.adaptation) audio.playDirectorCue(sim.director.activeCallout?.classifierId);
    if (sim.phase === 'OVERDRIVE' && lastPhaseRef.current !== 'OVERDRIVE') {
      audio.playOverdriveCue();
      if (sim.state === 'PLAYING') audio.setMusic('musicOverdrive');
    }
    lastPhaseRef.current = sim.phase;
    if (sim.state === 'PLAYING') {
      if (sim.cues.telegraph) audio.playTelegraph();
      if (sim.cues.beamFire) audio.playBeamFire();
      if (sim.cues.ringFire) audio.playRingFire();
    }
    if (sim.cues.hit) audio.playHit();
    if (sim.cues.death) audio.playShieldsDown();
    if (sim.cues.clear) audio.playVictoryChord();
  }, []);

  if (route === 'leaderboard') {
    return (
      <Leaderboard
        scores={dailyScores}
        liveTelemetry={liveTelemetry}
        highScoreBanner={highScoreBanner}
      />
    );
  }

  const selectArena = (shape: ArenaShapeId) => {
    setSelectedArenaShape(shape);
    simulationRef.current.arenaShape = shape;
    // Browsing arenas counts as activity, so the demo or title screen does not cut in.
    sessionRef.current.titleIdleMs = 0;
    markSessionResultsInput(sessionRef.current);
  };

  const titleElement = (
    <TitleScreen
      kiosk={kiosk}
      muted={muted}
      mouseFollow={mouseFollow}
      reducedFlash={reducedFlash}
      selectedProfileId={selectedProfileId}
      selectedArenaShape={selectedArenaShape}
      profiles={PROFILES}
      topScores={dailyScores}
      personalBest={personalBest}
      onPlay={() => launchRun(false)}
      onToggleMouseFollow={() => setMouseFollow(v => !v)}
      onToggleMute={() => {
        audioRef.current?.unlock();
        setMuted(m => {
          const next = !m;
          audioRef.current?.setMuted(next);
          return next;
        });
      }}
      onToggleReducedFlash={() => setReducedFlash(v => !v)}
      onSelectProfile={setSelectedProfileId}
      onSelectArenaShape={selectArena}
      onOpenLeaderboardWindow={() => window.open('#/leaderboard', 'vectorstorm-leaderboard')}
      qualityMode={qualityMode}
      onToggleQuality={
        rendererMode === '3d' ? () => setQualityMode(q => (q === 'full' ? 'perf' : 'full')) : undefined
      }
      onSwitchTo2D={rendererMode === '3d' ? () => setRendererMode('2d') : undefined}
    />
  );

  const resultsElement = scoutReport ? (
    <ResultsScreen
      report={scoutReport}
      rank={resultRank}
      qualifiesTopTen={qualifiesTopTen}
      initialsOpen={initialsOpen}
      topScores={dailyScores}
      coachingLine={coachingLine}
      badges={runBadges}
      personalBest={personalBest}
      selectedArenaShape={selectedArenaShape}
      onSelectArenaShape={kiosk ? undefined : selectArena}
      onSaveInitials={persistCurrentRun}
      onSkipInitials={() => {
        sessionRef.current.initialsOpen = false;
        setInitialsOpen(false);
      }}
      onRetry={() => launchRun(true)}
      onTitle={() => {
        returnToTitle(sessionRef.current, simulationRef.current);
        setGameState('TITLE');
      }}
    />
  ) : null;

  if (rendererMode === '3d') {
    const activePlay =
      gameState === 'PLAYING' ||
      gameState === 'PAUSED' ||
      gameState === 'OUTRO' ||
      gameState === 'ATTRACT';

    return (
      <main className="relative h-screen w-screen overflow-hidden bg-[#11151B] text-[#E8E3D8]">
        {perfMonitor && <PerfOverlay monitor={perfMonitor} />}
        <Arena3DCanvas
          perfMonitor={perfMonitor ?? undefined}
          simulationRef={simulationRef}
          mouseFollow={mouseFollow}
          reducedFlash={reducedFlash}
          arenaShape={selectedArenaShape}
          qualityMode={qualityMode}
          runNonce={runNonce}
          instantRestart={instantRestart}
          onHudUpdate={setHud}
          onRenderStats={setRenderStats}
          onStateChange={handleStateChange}
          onAudioCues={handleAudioCues}
          onTelemetry={snap => {
            if (simulationRef.current.state === 'PLAYING' || simulationRef.current.state === 'ATTRACT') {
              channelRef.current?.publishTelemetry(snap);
            }
          }}
          onUserActivity={() => {
            audioRef.current?.unlock();
            if (simulationRef.current.state === 'ATTRACT') {
              wasAttractRunRef.current = false;
              returnToTitle(sessionRef.current, simulationRef.current);
              setGameState('TITLE');
            }
          }}
          onPlayerInputInRun={() => markSessionRunInput(sessionRef.current)}
          onBlurPause={() => {
            pauseSessionOnBlur(sessionRef.current, simulationRef.current);
            audioRef.current?.setPaused(true);
            setGameState(simulationRef.current.state);
          }}
          onFocusResume={() => {
            resumeSessionOnFocus(sessionRef.current, simulationRef.current);
            if (!sessionRef.current.manualPause) {
              audioRef.current?.setPaused(false);
            }
            setGameState(simulationRef.current.state);
          }}
          onWebGLUnavailable={() => setRendererMode('2d')}
        />

        {activePlay && (
          <PrecisionHud
            hud={hud}
            qualityMode={qualityMode}
            muted={muted}
            kiosk={kiosk}
            perfEnabled={Boolean(perfMonitor)}
            renderStats={renderStats}
            arenaShape={selectedArenaShape}
            onToggleQuality={() => setQualityMode(q => (q === 'full' ? 'perf' : 'full'))}
            onToggleMute={() => {
              audioRef.current?.unlock();
              setMuted(m => {
                const next = !m;
                audioRef.current?.setMuted(next);
                return next;
              });
            }}
            onRestart={() => launchRun(true)}
            onPause={gameState === 'PLAYING' ? togglePause : undefined}
          />
        )}

        {gameState === 'PAUSED' && (
          <div
            role="dialog"
            aria-label="Paused menu"
            className="fixed inset-0 z-20 flex items-center justify-center bg-[#11151B]/80"
          >
            <div className="border border-[#E8E3D8]/35 bg-[#11151B]/95 px-8 py-6 text-center font-mono">
              <h2 className="text-2xl font-black tracking-[0.26em] text-[#E8E3D8]">PAUSED</h2>
              <div className="mt-5 flex flex-wrap justify-center gap-3">
                <button
                  type="button"
                  autoFocus
                  onClick={togglePause}
                  className="bg-[#D4F36A] px-4 py-2 text-sm font-black text-[#11151B] hover:bg-[#D4F36A]/85"
                >
                  RESUME
                </button>
                <button
                  type="button"
                  onClick={() => launchRun(true)}
                  className="border border-[#E8E3D8]/35 px-4 py-2 text-sm font-semibold text-[#E8E3D8] hover:bg-[#E8E3D8]/10"
                >
                  RESTART (R)
                </button>
                <button
                  type="button"
                  onClick={quitToTitle}
                  className="border border-[#E8E3D8]/35 px-4 py-2 text-sm font-semibold text-[#E8E3D8] hover:bg-[#E8E3D8]/10"
                >
                  QUIT TO MENU
                </button>
              </div>
              <p className="mt-2 text-xs text-[#A99BCB]">Esc or P to resume</p>
            </div>
          </div>
        )}

        {(gameState === 'TITLE' || gameState === 'RESULTS') && (
          <div className="fixed inset-0 z-20 flex items-center overflow-y-auto bg-gradient-to-r from-storm-ink from-30% via-storm-ink/80 via-50% to-transparent to-75% p-6 lg:px-20 lg:py-8">
            <div className="m-auto w-full">{gameState === 'TITLE' ? titleElement : resultsElement}</div>
          </div>
        )}
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-[#060B19] text-slate-100 flex flex-col lg:h-screen lg:overflow-hidden">
      {perfMonitor && <PerfOverlay monitor={perfMonitor} />}
      <header className="flex items-center justify-between border-b border-slate-900 px-5 py-3">
        <div className="flex items-center gap-3">
          <span className="font-mono text-sm font-black tracking-[0.26em] text-cyan-400">
            VECTOR STORM
          </span>
          {kiosk && (
            <span className="rounded bg-slate-800 px-2 py-0.5 font-mono text-[10px] uppercase tracking-wider text-slate-300">
              Kiosk
            </span>
          )}
        </div>
        <div className="flex items-center gap-2">
          {(gameState === 'PLAYING' || gameState === 'PAUSED' || gameState === 'ATTRACT') && (
            <button
              type="button"
              onClick={event => {
                launchRun(true);
                event.currentTarget.blur();
              }}
              className="rounded-lg border border-slate-700 px-3 py-1 font-mono text-xs text-slate-200 hover:bg-slate-800"
            >
              Restart (R)
            </button>
          )}
          {gameState === 'PLAYING' && (
            <button
              type="button"
              onClick={event => {
                togglePause();
                event.currentTarget.blur();
              }}
              className="rounded-lg border border-slate-700 px-3 py-1 font-mono text-xs text-slate-200 hover:bg-slate-800"
            >
              Pause (P)
            </button>
          )}
          <button
            type="button"
            onClick={event => {
              audioRef.current?.unlock();
              setMuted(m => {
                const next = !m;
                audioRef.current?.setMuted(next);
                return next;
              });
              event.currentTarget.blur();
            }}
            aria-label="Toggle Mute"
            className="rounded-lg border border-slate-700 px-3 py-1 font-mono text-xs text-slate-200 hover:bg-slate-800"
          >
            {muted ? 'Unmute (M)' : 'Mute (M)'}
          </button>
        </div>
      </header>

      <div className="flex-1 flex items-center justify-center p-4 sm:p-6 lg:p-2 lg:min-h-0">
        {gameState === 'TITLE' && titleElement}

        {(gameState === 'PLAYING' || gameState === 'PAUSED' || gameState === 'OUTRO' || gameState === 'ATTRACT') && (
          <div className="relative flex w-full max-w-6xl flex-col items-center justify-center gap-5 lg:flex-row lg:items-stretch">
            <div className="relative w-full max-w-[76vh] aspect-square lg:h-[calc(100vh-5.5rem)] lg:max-h-[820px] lg:w-auto lg:max-w-none lg:shrink-0">
              <ArenaCanvas
                perfMonitor={perfMonitor ?? undefined}
                simulationRef={simulationRef}
                mouseFollow={mouseFollow}
                reducedFlash={reducedFlash}
                onHudUpdate={setHud}
                onStateChange={handleStateChange}
                onAudioCues={handleAudioCues}
                onTelemetry={snap => {
                  if (simulationRef.current.state === 'PLAYING' || simulationRef.current.state === 'ATTRACT') {
                    channelRef.current?.publishTelemetry(snap);
                  }
                }}
                onUserActivity={() => {
                  audioRef.current?.unlock();
                  if (simulationRef.current.state === 'ATTRACT') {
                    wasAttractRunRef.current = false;
                    returnToTitle(sessionRef.current, simulationRef.current);
                    setGameState('TITLE');
                  }
                }}
                onPlayerInputInRun={() => markSessionRunInput(sessionRef.current)}
                onBlurPause={() => {
                  pauseSessionOnBlur(sessionRef.current, simulationRef.current);
                  audioRef.current?.setPaused(true);
                  setGameState(simulationRef.current.state);
                }}
                onFocusResume={() => {
                  resumeSessionOnFocus(sessionRef.current, simulationRef.current);
                  if (!sessionRef.current.manualPause) {
                    audioRef.current?.setPaused(false);
                  }
                  setGameState(simulationRef.current.state);
                }}
              />
              {gameState === 'PAUSED' && (
                <div
                  role="dialog"
                  aria-label="Paused menu"
                  className="absolute inset-0 flex items-center justify-center rounded-xl bg-[#060B19]/80 backdrop-blur-sm"
                >
                  <div className="text-center">
                    <h2 className="font-mono text-2xl font-black tracking-[0.2em] text-cyan-300">
                      PAUSED
                    </h2>
                    <div className="mt-5 flex flex-wrap justify-center gap-3">
                      <button
                        type="button"
                        autoFocus
                        onClick={togglePause}
                        className="rounded-lg bg-cyan-400 px-4 py-2 text-sm font-black text-slate-950 hover:bg-cyan-300"
                      >
                        RESUME
                      </button>
                      <button
                        type="button"
                        onClick={() => launchRun(true)}
                        className="rounded-lg border border-slate-600 px-4 py-2 text-sm font-semibold text-slate-200 hover:bg-slate-800"
                      >
                        RESTART (R)
                      </button>
                      <button
                        type="button"
                        onClick={quitToTitle}
                        className="rounded-lg border border-slate-600 px-4 py-2 text-sm font-semibold text-slate-200 hover:bg-slate-800"
                      >
                        QUIT TO MENU
                      </button>
                    </div>
                    <p className="mt-2 font-mono text-xs text-slate-300">
                      Esc or P to resume
                    </p>
                  </div>
                </div>
              )}
              {gameState === 'ATTRACT' && (
                <div className="pointer-events-none absolute inset-x-4 bottom-4 rounded-lg border border-cyan-500/40 bg-[#060B19]/85 px-4 py-2 text-center font-mono text-xs font-bold tracking-wider text-cyan-300">
                  ATTRACT MODE — PRESS ANY KEY OR CLICK TO PLAY
                </div>
              )}
            </div>
            <AiBrainHud snapshot={hud} />
          </div>
        )}

        {gameState === 'RESULTS' && resultsElement}
      </div>
    </main>
  );
}
