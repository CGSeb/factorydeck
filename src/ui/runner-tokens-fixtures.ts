import type { RemoveOutcome } from './runners-api.ts';
import type {
  CreateRunnerToken,
  CreateTokenOutcome,
  LoadRunnerTokens,
  RevokeRunnerToken,
  RunnerTokenItem,
  RunnerTokensView,
} from './runner-tokens-api.ts';

export const STORY_TOKEN = 'fdr_c3ludGhldGljLXN0b3J5LXRva2VuLW5vdC1yZWFs';

function token(
  id: number,
  name: string,
  extra: Partial<RunnerTokenItem> = {},
): RunnerTokenItem {
  return {
    id,
    name,
    createdBy: { id: 1, name: 'Ada' },
    createdAt: '2026-03-10T09:00:00Z',
    lastUsedAt: '2026-03-12T09:59:30Z',
    runners: 2,
    projects: 'all',
    ...extra,
  };
}

export const fleetToken = token(3, 'build-fleet');

export const unusedToken = token(5, 'spare', {
  createdBy: { id: 2, name: 'Grace' },
  createdAt: '2026-03-12T08:00:00Z',
  lastUsedAt: null,
  runners: 0,
});

export const quietToken = token(4, 'nightly', {
  lastUsedAt: '2026-03-11T22:00:00Z',
  runners: 0,
});

export const someTokens: RunnerTokenItem[] = [
  fleetToken,
  quietToken,
  unusedToken,
];

export function tokensResponse(tokens: RunnerTokenItem[]): RunnerTokensView {
  return { status: 'ok', tokens };
}

export function tokensLoaderOf(
  view: RunnerTokensView | undefined,
): LoadRunnerTokens {
  return () => Promise.resolve(view);
}

export function pendingTokens(): LoadRunnerTokens {
  return () => new Promise<undefined>(() => undefined);
}

export function createAnswer(outcome: CreateTokenOutcome): CreateRunnerToken {
  return () => Promise.resolve(outcome);
}

export function createdToken(name = 'build-fleet-2'): CreateTokenOutcome {
  return { status: 'created', token: { id: 9, name, token: STORY_TOKEN } };
}

export function pendingCreate(): CreateRunnerToken {
  return () => new Promise<CreateTokenOutcome>(() => undefined);
}

export function revokeAnswer(outcome: RemoveOutcome): RevokeRunnerToken {
  return () => Promise.resolve(outcome);
}

export function pendingRevoke(): RevokeRunnerToken {
  return () => new Promise<RemoveOutcome>(() => undefined);
}

export const limitedToken = token(6, 'limited', {
  runners: 1,
  projects: [
    { id: 1, name: 'alpha' },
    { id: 2, name: 'Beta' },
  ],
});

export const closedToken = token(7, 'closed', { runners: 0, projects: [] });
