/** What a runner puts in the environment of its job's agent: tests that inherit it would act on the real runner and instance. */
export const JOB_VARIABLES = [
  'FACTORYDECK_URL',
  'FACTORYDECK_RUNNER_TOKEN',
  'FACTORYDECK_RUNNER_NAME',
  'FACTORYDECK_RUNNER_SLOTS',
  'FACTORYDECK_RUNNER_LABELS',
  'FACTORYDECK_RUNNER_VERSION',
  'FACTORYDECK_DOCKER',
  'FACTORYDECK_SKILLS_SOURCE',
  'FACTORYDECK_JOB_ID',
  'FACTORYDECK_RUN_ID',
  'GH_TOKEN',
  'GH_HOST',
  'GH_ENTERPRISE_TOKEN',
  'GITLAB_TOKEN',
  'GITLAB_HOST',
  'GIT_USER_NAME',
  'GIT_USER_EMAIL',
  'CLAUDE_CODE_OAUTH_TOKEN',
  'ANTHROPIC_API_KEY',
  'OPENAI_API_KEY',
  'PLAYWRIGHT_WS_ENDPOINT',
  'own_session',
  'runner_only',
] as const;

export function clearJobEnvironment(
  env: Record<string, string | undefined>,
): void {
  for (const name of JOB_VARIABLES) delete env[name];
}
