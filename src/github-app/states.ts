import { randomBytes } from 'node:crypto';

export const STATE_LIFETIME_MS = 60 * 60 * 1000;
export const MAX_STATES = 100;

export interface PendingState {
  accountId: number;
  at: number;
}

export interface ManifestStates {
  create: (accountId: number) => string;
  take: (state: string | undefined) => PendingState | undefined;
}

export function manifestStates(
  now: () => number = () => Date.now(),
): ManifestStates {
  const states = new Map<string, PendingState>();
  return {
    create: (accountId) => {
      const state = randomBytes(32).toString('base64url');
      states.set(state, { accountId, at: now() });
      while (states.size > MAX_STATES) {
        const [oldest] = states.keys();
        if (oldest === undefined) break;
        states.delete(oldest);
      }
      return state;
    },
    take: (state) => {
      if (state === undefined) return undefined;
      const found = states.get(state);
      states.delete(state);
      if (found === undefined || now() - found.at > STATE_LIFETIME_MS) {
        return undefined;
      }
      return found;
    },
  };
}
