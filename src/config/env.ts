import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { z } from 'zod';

const EnvSchema = z.object({
  DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
  FACTORYDECK_PORT: z.preprocess(
    (value) => (value === '' ? undefined : value),
    z.coerce.number().int().min(1).max(65_535).default(4317),
  ),
  FACTORYDECK_REFRESH_SECONDS: z.preprocess(
    (value) => (value === '' ? undefined : value),
    z.coerce.number().int().min(1).max(86_400).default(10),
  ),
  FACTORYDECK_INACTIVE_AFTER_MINUTES: z.preprocess(
    (value) => (value === '' ? undefined : value),
    z.coerce.number().int().min(1).default(30),
  ),
  FACTORYDECK_COLLECT_INTERVAL_MINUTES: z.preprocess(
    (value) => (value === '' ? undefined : value),
    z.coerce.number().int().min(1).default(5),
  ),
  FACTORYDECK_SECRET_KEY: z.preprocess(
    (value) =>
      typeof value === 'string' && value.trim() === '' ? undefined : value,
    z.string().optional(),
  ),
});

export type Env = z.output<typeof EnvSchema>;

/** Parses the environment, failing with every invalid variable listed. */
export function validateEnv(raw: Record<string, unknown>): Env {
  const result = EnvSchema.safeParse(raw);
  if (!result.success) {
    throw new Error(`Invalid environment:\n${z.prettifyError(result.error)}`);
  }
  return result.data;
}

const ROOT = join(import.meta.dirname, '..', '..');

/** The repository root `.env`, shared with Docker Compose. */
export const ROOT_ENV_FILE = join(ROOT, '.env');

/** Loads the root `.env` into `process.env` when it exists. */
export function loadRootEnvFile(): void {
  if (existsSync(ROOT_ENV_FILE)) {
    process.loadEnvFile(ROOT_ENV_FILE);
  }
}

const FROM_THE_CLI = 'sessions come from the CLI (factorydeck push)';

const REMOVED_VARIABLES = [
  ['CLAUDE_PROJECTS_DIR', `${FROM_THE_CLI}.`],
  ['CODEX_SESSIONS_DIR', `${FROM_THE_CLI}.`],
  [
    'FACTORYDECK_INGEST_INTERVAL_SECONDS',
    `${FROM_THE_CLI}; pages reload every FACTORYDECK_REFRESH_SECONDS.`,
  ],
] as const;

export function removedVariableLines(
  raw: Record<string, string | undefined>,
): string[] {
  return REMOVED_VARIABLES.filter(
    ([name]) => (raw[name] ?? '').trim() !== '',
  ).map(([name, reason]) => `${name} is no longer used: ${reason}`);
}
