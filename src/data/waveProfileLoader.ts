/// <reference types="vite/client" />

import { validateWaveProfiles, type WaveProfile } from '../engine/WaveSchema';

const localProfileModules = import.meta.glob('./waveProfiles.local.json', { eager: true });

function localProfileValue(): unknown {
  const moduleValue = localProfileModules['./waveProfiles.local.json'];
  if (typeof moduleValue === 'object' && moduleValue !== null && 'default' in moduleValue) {
    return moduleValue.default;
  }
  return moduleValue;
}

export function mergeWaveProfiles(
  authored: readonly WaveProfile[],
  localUnknown: unknown,
): readonly WaveProfile[] {
  if (localUnknown === undefined) {
    return authored;
  }

  try {
    const localProfiles = validateWaveProfiles(localUnknown);
    return validateWaveProfiles([...authored, ...localProfiles]);
  } catch {
    return authored;
  }
}

export function loadAvailableWaveProfiles(authored: readonly WaveProfile[]): readonly WaveProfile[] {
  return mergeWaveProfiles(authored, localProfileValue());
}
