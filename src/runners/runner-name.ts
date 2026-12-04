export const RUNNER_HEADER = 'X-FactoryDeck-Runner';
export const RUNNER_TOKEN_PREFIX = 'fdr_';
export const MAX_RUNNER_NAME = 64;
const RUNNER_NAME = /^[A-Za-z0-9._-]{1,64}$/;

export function isRunnerName(value: string | undefined): value is string {
  return value !== undefined && RUNNER_NAME.test(value);
}

export function runnerNameOf(value: string | undefined): string | undefined {
  const trimmed = value?.trim();
  return isRunnerName(trimmed) ? trimmed : undefined;
}
