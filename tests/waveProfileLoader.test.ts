import { describe, expect, it, vi } from 'vitest';

const mockedLocal = vi.hoisted(() => ({
  id: 'grid-integration-test',
  name: 'GRID Integration Test',
  source: 'grid-aggregate' as const,
  phases: [
    {
      startSec: 0,
      endSec: 60,
      burstIntervalMs: 650,
      angularSpreadDeg: 50,
      density: 1.1,
      hazardWeights: { crossfireVector: 1 },
    },
  ],
}));

vi.mock('../src/data/waveProfileLoader', async importOriginal => {
  const actual = await importOriginal<typeof import('../src/data/waveProfileLoader')>();
  return {
    ...actual,
    loadAvailableWaveProfiles: (authoredProfiles: readonly WaveProfile[]) => [
      ...authoredProfiles,
      mockedLocal,
    ],
  };
});

import { mergeWaveProfiles } from '../src/data/waveProfileLoader';
import { createSimulation, getAvailableWaveProfiles, resetRun } from '../src/engine/Simulation';
import type { WaveProfile } from '../src/engine/WaveSchema';

const authored: WaveProfile[] = [
  {
    id: 'authored-test',
    name: 'Authored Test',
    source: 'authored',
    phases: [
      {
        startSec: 0,
        endSec: 60,
        burstIntervalMs: 900,
        angularSpreadDeg: 30,
        density: 1,
        hazardWeights: { sweepBeam: 1 },
      },
    ],
  },
];

const local = [
  {
    id: 'grid-test',
    name: 'GRID Test',
    source: 'grid-aggregate',
    phases: [
      {
        startSec: 0,
        endSec: 60,
        burstIntervalMs: 700,
        angularSpreadDeg: 45,
        density: 1.2,
        hazardWeights: { pulseRing: 1 },
      },
    ],
  },
];

describe('mergeWaveProfiles', () => {
  it('returns authored profiles when the optional local input is absent', () => {
    expect(mergeWaveProfiles(authored, undefined)).toEqual(authored);
  });

  it('validates and appends local aggregate profiles when present', () => {
    expect(mergeWaveProfiles(authored, local)).toEqual([...authored, ...local]);
  });

  it('falls back to authored profiles when local input is malformed', () => {
    const malformed = [{ ...local[0], phases: [{ ...local[0].phases[0], density: -1 }] }];

    expect(mergeWaveProfiles(authored, malformed)).toEqual(authored);
  });

  it('makes a validated local profile selectable by resetRun', () => {
    const simulation = createSimulation();
    expect(getAvailableWaveProfiles()).toContainEqual(mockedLocal);

    resetRun(simulation, 42, { profileId: mockedLocal.id });

    expect(simulation.activeProfile).toEqual(mockedLocal);
  });
});
