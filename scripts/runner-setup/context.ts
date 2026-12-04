export type CommandResult =
  { code: number; stdout: string; stderr: string } | { failure: string };

export interface RunOptions {
  timeoutMs?: number;
  input?: string;
}

export type Run = (
  program: string,
  args: string[],
  options?: RunOptions,
) => Promise<CommandResult>;

export type Env = Record<string, string | undefined>;

export interface SetupContext {
  env: Env;
  home: string;
  hostname: string;
  hostHostnameFile: string;
  run: Run;
  out: (line: string) => void;
  err: (line: string) => void;
  now: () => number;
}

export const NETWORK_TIMEOUT_MS = 60_000;

export function value(env: Env, name: string): string | undefined {
  const given = (env[name] ?? '').trim();
  return given === '' ? undefined : given;
}

export function lastLine(text: string): string {
  const lines = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line !== '');
  return lines.at(-1) ?? '';
}

export function errorOf(result: CommandResult): string | undefined {
  if ('failure' in result) return result.failure;
  if (result.code === 0) return undefined;
  const line = lastLine(result.stderr) || lastLine(result.stdout);
  return line === '' ? `exit code ${String(result.code)}` : line;
}
