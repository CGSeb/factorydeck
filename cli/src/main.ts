#!/usr/bin/env node
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { homedir, hostname } from 'node:os';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import type { Context } from './context.ts';
import { execCommand } from './exec.ts';
import { HOME_VARIABLE, type HomeSource, cliHome } from './home.ts';
import { run } from './run.ts';

const EXIT_INTERRUPTED = 130;
const REQUEST_TIMEOUT_MS = 10_000;
const UPLOAD_TIMEOUT_MS = 60_000;
const INPUT_TIMEOUT_MS = 1_000;
const INPUT_LIMIT_BYTES = 1024 * 1024;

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

function drainInput(): Promise<void> {
  const input = process.stdin;
  if (input.isTTY) return Promise.resolve();
  return new Promise((resolve) => {
    let size = 0;
    const done = (): void => {
      clearTimeout(timer);
      input.removeAllListeners('data');
      input.destroy();
      resolve();
    };
    const timer = setTimeout(done, INPUT_TIMEOUT_MS);
    input.on('data', (chunk: Buffer) => {
      size += chunk.length;
      if (size >= INPUT_LIMIT_BYTES) done();
    });
    input.once('end', done);
    input.once('error', done);
    input.resume();
  });
}

function absoluteFolder(name: string, source: HomeSource): void {
  const value = (process.env[name] ?? '').trim();
  if (value === '' || value === '~' || value.startsWith('~/')) return;
  process.env[name] = path.resolve(source.cwd, value);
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
    hostname: hostname(),
    now: () => Date.now(),
    sleep: (ms) => delay(ms),
    launch,
    startBackground,
    drainInput,
    output: {
      out: (line) => process.stdout.write(`${line}\n`),
      err: (line) => process.stderr.write(`${line}\n`),
      terminal: process.stdout.isTTY === true,
    },
  };
}

process.on('SIGINT', () => process.exit(EXIT_INTERRUPTED));
process.exitCode = await run(process.argv.slice(2), context());
