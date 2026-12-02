import { describe, expect, it } from 'vitest';
import * as waveSchema from '../src/engine/WaveSchema';
import authoredProfiles from '../src/data/waveProfiles.json';

const validProfiles = Array.from({ length: 6 }, (_, index) => ({
  id: `authored-${index}`,
  name: `Authored ${index}`,
  source: 'authored',
  phases: [
    {
      startSec: 0,
      endSec: 60,
      burstIntervalMs: 900,
      angularSpreadDeg: 30,
      density: 1,
      hazardWeights: { sweepBeam: 0.6, pulseRing: 0.4 },
    },
  ],
}));

describe('validateWaveProfiles', () => {
  function getValidator(): (value: unknown) => unknown {
    const validate = (waveSchema as unknown as Record<string, unknown>).validateWaveProfiles;
    expect(validate).toBeTypeOf('function');
    return validate as (value: unknown) => unknown;
  }

  it('accepts six valid hand-authored profiles', () => {
    expect(getValidator()(authoredProfiles)).toHaveLength(6);
  });

  it('rejects invalid phase ranges', () => {
    const invalidProfiles = structuredClone(validProfiles);
    invalidProfiles[0].phases[0].endSec = 0;
    const validate = getValidator();

    expect(() => validate(invalidProfiles)).toThrow();
  });

  it('rejects non-finite numeric values', () => {
    const invalidProfiles = structuredClone(validProfiles);
    invalidProfiles[0].phases[0].density = Number.POSITIVE_INFINITY;
    const validate = getValidator();

    expect(() => validate(invalidProfiles)).toThrow();
  });

  it('rejects unsupported hazard weights', () => {
    const invalidProfiles = structuredClone(validProfiles);
    (invalidProfiles[0].phases[0].hazardWeights as Record<string, number>).unknown = 1;
    const validate = getValidator();

    expect(() => validate(invalidProfiles)).toThrow();
  });
});