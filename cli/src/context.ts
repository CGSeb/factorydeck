import type { BrowserSource, Launch } from './browser.ts';
import type { HomeSource } from './home.ts';
import type { Http } from './http.ts';

export interface Output {
  out: (line: string) => void;
  err: (line: string) => void;
  terminal: boolean;
}

export type Exec = (
  command: string,
  args: string[],
  cwd?: string,
) => Promise<string | undefined>;

export type SchedulerAnswer =
  { code: number; stdout: Buffer; stderr: Buffer } | { failure: string };

export type RunScheduler = (
  command: string,
  args: string[],
  input?: Buffer,
) => Promise<SchedulerAnswer>;

export interface Context extends HomeSource, BrowserSource, Http {
  uploadTimeoutMs: number;
  exec: Exec;
  runScheduler: RunScheduler;
  uid: number;
  hostname: string;
  now: () => number;
  sleep: (ms: number, signal?: AbortSignal) => Promise<void>;
  runnerTimeoutMs: number;
  onStop: (stop: () => void) => void;
  launch: Launch;
  startBackground: (args: string[]) => Promise<void>;
  drainInput: () => Promise<void>;
  output: Output;
  nodePath: string;
  entryFile: string;
}

const MACHINE_LENGTH = 80;

export function machineName(hostname: string): string {
  const trimmed = hostname.trim();
  if (trimmed === '') return 'unknown';
  return Array.from(trimmed).slice(0, MACHINE_LENGTH).join('').trim();
}
