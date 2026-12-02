import type { HudSnapshot } from '../components/AiBrainHud';
import type { ScoreRecord } from './leaderboardStore';

export const BOOTH_CHANNEL_NAME = 'vectorstorm-booth';

export type BoothRoute = 'game' | 'leaderboard';

export type BoothMessage =
  | { type: 'TELEMETRY'; payload: HudSnapshot }
  | { type: 'SCORE_SAVED' | 'NEW_HIGH_SCORE'; payload: ScoreRecord };

export interface BroadcastChannelLike {
  onmessage: ((event: { data: unknown }) => void) | null;
  postMessage(data: unknown): void;
  close(): void;
}

export interface BoothChannelAdapter {
  publishTelemetry(payload: HudSnapshot): void;
  publishScoreSaved(record: ScoreRecord, isNewHighScore: boolean): void;
  subscribe(handler: (message: BoothMessage) => void): () => void;
  close(): void;
}

export function getBoothRoute(hash: string): BoothRoute {
  const normalized = hash.trim().toLowerCase().replace(/\/+$/, '');
  return normalized === '#/leaderboard' ? 'leaderboard' : 'game';
}

function defaultChannelFactory(name: string): BroadcastChannelLike | null {
  if (typeof window === 'undefined' || typeof window.BroadcastChannel !== 'function') {
    return null;
  }
  return new window.BroadcastChannel(name) as unknown as BroadcastChannelLike;
}

export function createBoothChannel(
  factory?: (name: string) => BroadcastChannelLike | null,
): BoothChannelAdapter {
  let channel: BroadcastChannelLike | null = null;
  try {
    channel = factory ? factory(BOOTH_CHANNEL_NAME) : defaultChannelFactory(BOOTH_CHANNEL_NAME);
  } catch {
    channel = null;
  }

  const listeners = new Set<(message: BoothMessage) => void>();
  if (channel) {
    channel.onmessage = event => {
      const data = event.data as Partial<BoothMessage> | null;
      if (!data || typeof data !== 'object' || typeof data.type !== 'string') {
        return;
      }
      for (const listener of listeners) {
        listener(data as BoothMessage);
      }
    };
  }

  return {
    publishTelemetry(payload: HudSnapshot) {
      try {
        channel?.postMessage({ type: 'TELEMETRY', payload });
      } catch {
        // Ignore closed or unavailable channel
      }
    },

    publishScoreSaved(record: ScoreRecord, isNewHighScore: boolean) {
      try {
        channel?.postMessage({
          type: isNewHighScore ? 'NEW_HIGH_SCORE' : 'SCORE_SAVED',
          payload: record,
        });
      } catch {
        // Ignore
      }
    },

    subscribe(handler: (message: BoothMessage) => void) {
      listeners.add(handler);
      return () => {
        listeners.delete(handler);
      };
    },

    close() {
      listeners.clear();
      try {
        channel?.close();
      } catch {
        // Ignore
      }
    },
  };
}
