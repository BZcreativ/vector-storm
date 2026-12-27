import { useCallback, useEffect, useRef, useState } from 'react';
import { AiBrainHud, type HudSnapshot } from './components/AiBrainHud';
import { ArenaCanvas, buildHudSnapshot } from './components/ArenaCanvas';
import { Leaderboard } from './components/Leaderboard';
import { PerfOverlay } from './components/PerfOverlay';
import { ResultsScreen } from './components/ResultsScreen';
import { TitleScreen } from './components/TitleScreen';
import { buildScoutReport, type ScoutReport } from './engine/ScoutReport';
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
import { createSimulation, getAvailableWaveProfiles, type Simulation } from './engine/Simulation';
import { createAudioSynth, type AudioSynth } from './render/AudioSynth';
import { createPerfMonitor, type PerfMonitor } from './utils/perfMonitor';
import { createBoothChannel, getBoothRoute, type BoothChannelAdapter, type BoothRoute } from './utils/boothChannel';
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

  const simRef = useRef<Simulation | null>(null);
  if (!simRef.current) {
    simRef.current = createSimulation();
  }
  const simulationRef = simRef as React.MutableRefObject<Simulation>;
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
  const [dailyScores, setDailyScores] = useState<ScoreRecord[]>(() => getDailyScores(new Date()));
  const [scoutReport, setScoutReport] = useState<ScoutReport | null>(null);
  const [initialsOpen, setInitialsOpen] = useState(false);
  const [resultRank, setResultRank] = useState(1);
  const [qualifiesTopTen, setQualifiesTopTen] = useState(false);
  const [liveTelemetry, setLiveTelemetry] = useState<HudSnapshot | null>(null);
  const [highScoreBanner, setHighScoreBanner] = useState<ScoreRecord | null>(null);
  const scoreSavedForRunRef = useRef(false);
  const wasAttractRunRef = useRef(false);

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
    const unsub = channel?.subscribe(message => {
      if (message.type === 'TELEMETRY') {
        setLiveTelemetry(message.payload);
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

  const launchRun = useCallback(() => {
    audioRef.current?.unlock();
    audioRef.current?.setPaused(false);
    requestKioskFullscreenIfNeeded(sessionRef.current, () => {
      document.documentElement.requestFullscreen?.().catch(() => {});
    });
    seedCounterRef.current += 1;
    scoreSavedForRunRef.current = false;
    wasAttractRunRef.current = false;
    setScoutReport(null);
    setInitialsOpen(false);
    startSessionRun(sessionRef.current, simulationRef.current, seedCounterRef.current, {
      spawnWaves: true,
      profileId: selectedProfileId,
      enableShouldClassifiers: true,
    });
    setGameState('PLAYING');
    setHud(buildHudSnapshot(simulationRef.current));
  }, [selectedProfileId, simulationRef]);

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
        const qualifies = qualifiesForDailyTopTen(report.score, now);
        const rank = getDailyRank(report.score, now);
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
          startAttractDemo(sessionRef.current, sim, seedCounterRef.current, selectedProfileId);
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
  }, [route, persistCurrentRun, selectedProfileId, simulationRef]);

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
      if (action === 'START_RUN' || action === 'RESTART_RUN') {
        event.preventDefault();
        launchRun();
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

  if (route === 'leaderboard') {
    return (
      <main className="min-h-screen bg-[#060B19] text-slate-100 flex flex-col">
        <header className="flex items-center justify-between border-b border-slate-900 px-6 py-4">
          <span className="font-mono text-base font-black tracking-[0.28em] text-cyan-400">
            VECTOR STORM · BOOTH LEADERBOARD
          </span>
          <span className="font-mono text-xs text-slate-400">OFFLINE LOCAL SYNC</span>
        </header>
        <div className="flex-1 flex items-center justify-center p-6">
          <Leaderboard
            scores={dailyScores}
            title="Today's Top 10"
            liveTelemetry={liveTelemetry}
            highScoreBanner={highScoreBanner}
          />
        </div>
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
                launchRun();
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
        {gameState === 'TITLE' && (
          <TitleScreen
            kiosk={kiosk}
            muted={muted}
            mouseFollow={mouseFollow}
            reducedFlash={reducedFlash}
            selectedProfileId={selectedProfileId}
            profiles={PROFILES}
            topScores={dailyScores}
            onPlay={launchRun}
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
            onOpenLeaderboardWindow={() => window.open('#/leaderboard', 'vectorstorm-leaderboard')}
          />
        )}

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
                onAudioCues={sim => {
                  const audio = audioRef.current;
                  if (!audio) return;
                  audio.schedulePulse(sim.runTimeMs, sim.state === 'PLAYING');
                  if (sim.cues.graze) audio.playGraze(sim.cues.grazeMultiplier);
                  if (sim.cues.phase) audio.playPhase();
                  if (sim.cues.dash) audio.playDash();
                  if (sim.cues.dashReady) audio.playDashReady();
                  if (sim.cues.hit) audio.playHit();
                  if (sim.cues.adaptation) audio.playAdaptation();
                  if (sim.cues.death) audio.playDeath();
                  if (sim.cues.clear) audio.playClear();
                }}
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
                        onClick={launchRun}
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

        {gameState === 'RESULTS' && scoutReport && (
          <ResultsScreen
            report={scoutReport}
            rank={resultRank}
            qualifiesTopTen={qualifiesTopTen}
            initialsOpen={initialsOpen}
            topScores={dailyScores}
            onSaveInitials={persistCurrentRun}
            onSkipInitials={() => {
              sessionRef.current.initialsOpen = false;
              setInitialsOpen(false);
            }}
            onRetry={launchRun}
            onTitle={() => {
              returnToTitle(sessionRef.current, simulationRef.current);
              setGameState('TITLE');
            }}
          />
        )}
      </div>
    </main>
  );
}
