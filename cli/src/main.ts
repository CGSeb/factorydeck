#!/usr/bin/env node
import { spawn } from 'node:child_process';
import { readFileSync, realpathSync } from 'node:fs';
import { homedir, hostname } from 'node:os';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import type { Context } from './context.ts';
import { execCommand, runScheduler } from './exec.ts';
import { drainInput } from './input.ts';
import { HOME_VARIABLE, type HomeSource, cliHome } from './home.ts';
import { run } from './run.ts';
import { stopOnSignals } from './signals.ts';

const REQUEST_TIMEOUT_MS = 10_000;
const RUNNER_TIMEOUT_MS = 15_000;
const UPLOAD_TIMEOUT_MS = 60_000;

function procVersion(): string {
  try {
    return readFileSync('/proc/version', 'utf8');
  } catch {
    return '';
  }
}

function launch(command: string, args: string[]): Promise<boolean> {
  return new Promise((resolve) => {
    const child = spawn(command, args, {
      stdio: 'ignore',
      detached: true,
      windowsHide: true,
    });
    child.once('error', () => resolve(false));
    child.once('spawn', () => {
      child.unref();
      resolve(true);
    });
  });
}

function startBackground(args: string[]): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(
      process.execPath,
      [...process.execArgv, path.resolve(process.argv[1] ?? ''), ...args],
      { detached: true, stdio: 'ignore', windowsHide: true, cwd: homedir() },
    );
    child.once('error', reject);
    child.once('spawn', () => {
      child.unref();
      resolve();
    });
  });
}

function absoluteFolder(name: string, source: HomeSource): void {
  const value = (process.env[name] ?? '').trim();
  if (value === '' || value === '~' || value.startsWith('~/')) return;
  process.env[name] = path.resolve(source.cwd, value);
}

function entryFile(): string {
  const file = path.resolve(process.argv[1] ?? '');
  try {
    return realpathSync(file);
  } catch {
    return file;
  }
}

function context(): Context {
  const source = {
    env: process.env,
    platform: process.platform,
    homedir: homedir(),
    cwd: process.cwd(),
  };
  if ((process.env[HOME_VARIABLE] ?? '').trim() !== '') {
    process.env[HOME_VARIABLE] = cliHome(source);
  }
  absoluteFolder('CLAUDE_PROJECTS_DIR', source);
  absoluteFolder('CODEX_SESSIONS_DIR', source);
  return {
    ...source,
    procVersion,
    fetch,
    timeoutMs: REQUEST_TIMEOUT_MS,
    uploadTimeoutMs: UPLOAD_TIMEOUT_MS,
    exec: execCommand,
    runScheduler,
    uid: process.getuid?.() ?? 0,
    hostname: hostname(),
    now: () => Date.now(),
    sleep: (ms, signal) =>
      delay(ms, undefined, { signal }).catch(() => undefined),
    runnerTimeoutMs: RUNNER_TIMEOUT_MS,
    onStop,
    launch,
    startBackground,
    drainInput: () => drainInput(process.stdin),
    nodePath: process.execPath,
    entryFile: entryFile(),
    output: {
      out: (line) => process.stdout.write(`${line}\n`),
      err: (line) => process.stderr.write(`${line}\n`),
      terminal: process.stdout.isTTY === true,
    },
  };
}

const onStop = stopOnSignals({
  on: (signal, listener) => process.on(signal, listener),
  exit: (code) => process.exit(code),
});
process.exitCode = await run(process.argv.slice(2), context());
