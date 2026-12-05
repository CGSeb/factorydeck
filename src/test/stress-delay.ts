import fs from 'node:fs';
import fsp from 'node:fs/promises';
import { syncBuiltinESMExports } from 'node:module';
import path from 'node:path';
import { expect } from 'vitest';

export const STRESS_SEED_VARIABLE = 'FACTORYDECK_STRESS_SEED';
export const STRESS_MAX_DELAY_MS = 500;

const MARKER = 'factorydeck-stress-delay';
const MASK = 0x7fffffffn;
const TRAP_INDEX_BASE = 1000;

function fnv1a(text: string): bigint {
  let hash = 0x811c9dc5;
  for (const byte of Buffer.from(text, 'utf8')) {
    hash = Math.imul(hash ^ byte, 0x01000193) >>> 0;
  }
  return BigInt(hash);
}

/** The part of a call's delay that the seed, the test and the program fix; the call's index is mixed in last. */
export function stressBase(
  seed: number,
  test: string,
  program: string,
): number {
  return Number(fnv1a(`${String(seed)}\0${test}\0${program}`));
}

/** Milliseconds, from 0 to 500, that the call numbered `index` of a program waits. The shell function of an instrumented program computes the same value. */
export function stressDelayMs(base: number, index: number): number {
  let x = (BigInt(base) ^ (BigInt(index) * 2654435761n)) & MASK;
  x = (x * 1103515245n + 12345n) & MASK;
  x ^= x >> 13n;
  x = (x * 1103515245n + 12345n) & MASK;
  return Number((x >> 8n) % BigInt(STRESS_MAX_DELAY_MS + 1));
}

export interface StressProgram {
  seed: number;
  test: string;
  /** The path the program is written to: its name is part of the delay, its folder holds the counter of its calls. */
  file: string;
}

function counterOf(file: string): string {
  return path.join(path.dirname(file), `.${path.basename(file)}.stress-calls`);
}

function quoted(text: string): string {
  return `'${text.replaceAll("'", `'\\''`)}'`;
}

function shellPrelude(base: number, counter: string): string {
  return [
    `# ${MARKER}`,
    '__stress_wait() {',
    `  { echo >> ${quoted(counter)}; } 2>/dev/null`,
    `  __stress_n=$(wc -l < ${quoted(counter)} 2>/dev/null)`,
    '  __stress_x=$(( (' +
      String(base) +
      ' ^ (($__stress_n + 0 - 1) * 2654435761)) & 2147483647 ))',
    '  __stress_x=$(( (__stress_x * 1103515245 + 12345) & 2147483647 ))',
    '  __stress_x=$(( __stress_x ^ (__stress_x >> 13) ))',
    '  __stress_x=$(( (__stress_x * 1103515245 + 12345) & 2147483647 ))',
    '  __stress_ms=$(( (__stress_x >> 8) % 501 ))',
    '  sleep "$((__stress_ms / 1000)).$(printf %03d "$((__stress_ms % 1000))")"',
    '}',
    '__stress_wait',
  ].join('\n');
}

function nodeWait(ms: number): string {
  return `Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0,${String(ms)});`;
}

function nodePrelude(base: number, counter: string): string {
  return [
    `// ${MARKER}`,
    `{const f=process.getBuiltinModule("node:fs");const p=${JSON.stringify(counter)};let n=1;try{f.appendFileSync(p,"\\n");n=f.readFileSync(p,"utf8").length}catch{}`,
    `let x=(${String(base)}n^(BigInt(n-1)*2654435761n))&0x7fffffffn;`,
    'x=(x*1103515245n+12345n)&0x7fffffffn;x^=x>>13n;x=(x*1103515245n+12345n)&0x7fffffffn;',
    'Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0,Number((x>>8n)%501n));}',
  ].join('');
}

/** Adds, to a shell or Node program, a random wait before it acts and at the start of each signal trap it declares. Anything else is returned as it is. */
export function instrumentProgram(
  script: string,
  program: StressProgram,
): string {
  if (!script.startsWith('#!') || script.includes(MARKER)) return script;
  const lineEnd = script.indexOf('\n');
  const shebang = lineEnd === -1 ? script : script.slice(0, lineEnd);
  const rest = lineEnd === -1 ? '' : script.slice(lineEnd + 1);
  const isNode = /\bnode\b/.test(shebang);
  const isShell = /\b(?:ba|da|z|a)?sh\b/.test(shebang);
  if (!isNode && !isShell) return script;
  const name = path.basename(program.file);
  const base = stressBase(program.seed, program.test, name);
  let trapCount = 0;
  const trapWait = (): string => {
    trapCount += 1;
    return nodeWait(stressDelayMs(base, TRAP_INDEX_BASE + trapCount));
  };
  const body = rest
    .replace(
      /\btrap(\s+)(["'])(?!\2)/g,
      (match, space: string, quote: string) =>
        isShell && !isNode ? `trap${space}${quote}__stress_wait; ` : match,
    )
    .replace(
      /(process\.on\(\s*["']SIG[A-Z0-9]+["']\s*,\s*(?:\(\s*\)\s*=>|function\s*\(\s*\))\s*\{)/g,
      (_match, head: string) => `${head} ${trapWait()}`,
    );
  const prelude = isNode
    ? nodePrelude(base, counterOf(program.file))
    : shellPrelude(base, counterOf(program.file));
  return `${shebang}\n${prelude}\n${body}`;
}

function pathOf(file: unknown): string | undefined {
  if (typeof file === 'string') return file;
  if (file instanceof URL && file.protocol === 'file:') {
    return file.pathname;
  }
  return undefined;
}

function modeOf(options: unknown): number | undefined {
  if (typeof options !== 'object' || options === null) return undefined;
  const mode = (options as { mode?: unknown }).mode;
  return typeof mode === 'number' ? mode : undefined;
}

function currentTest(): string {
  const { testPath, currentTestName } = expect.getState();
  const file = testPath === undefined ? '' : path.relative('.', testPath);
  return `${file} > ${currentTestName ?? ''}`;
}

function isExecutable(mode: number | undefined): boolean {
  return mode !== undefined && (mode & 0o111) !== 0;
}

function programOf(seed: number, file: string): StressProgram {
  fs.rmSync(counterOf(file), { force: true });
  return { seed, test: currentTest(), file };
}

function installAsync(seed: number): () => void {
  const { writeFile, chmod } = fsp;
  const patched: Pick<typeof fsp, 'writeFile' | 'chmod'> = {
    async writeFile(file, data, options) {
      const target = pathOf(file);
      if (target !== undefined && typeof data === 'string') {
        const existing = await fsp.stat(target).catch(() => undefined);
        if (isExecutable(modeOf(options)) || isExecutable(existing?.mode)) {
          const script = instrumentProgram(data, programOf(seed, target));
          return writeFile.call(fsp, file, script, options);
        }
      }
      return writeFile.call(fsp, file, data, options);
    },
    async chmod(file, mode) {
      const target = pathOf(file);
      if (target !== undefined && isExecutable(Number(mode))) {
        const content = await fsp
          .readFile(target, 'utf8')
          .catch(() => undefined);
        if (content?.startsWith('#!') === true) {
          const script = instrumentProgram(content, programOf(seed, target));
          await writeFile.call(fsp, target, script);
        }
      }
      return chmod.call(fsp, file, mode);
    },
  };
  Object.assign(fsp, patched);
  return () => {
    Object.assign(fsp, { writeFile, chmod });
  };
}

function installSync(seed: number): () => void {
  const { writeFileSync, chmodSync } = fs;
  const patched: Pick<typeof fs, 'writeFileSync' | 'chmodSync'> = {
    writeFileSync(file, data, options) {
      const target = pathOf(file);
      if (
        target !== undefined &&
        typeof data === 'string' &&
        (isExecutable(modeOf(options)) ||
          isExecutable(fs.statSync(target, { throwIfNoEntry: false })?.mode))
      ) {
        const script = instrumentProgram(data, programOf(seed, target));
        return writeFileSync.call(fs, file, script, options);
      }
      return writeFileSync.call(fs, file, data, options);
    },
    chmodSync(file, mode) {
      const target = pathOf(file);
      if (target !== undefined && isExecutable(Number(mode))) {
        let content: string | undefined;
        try {
          content = fs.readFileSync(target, 'utf8');
        } catch {
          content = undefined;
        }
        if (content?.startsWith('#!') === true) {
          const script = instrumentProgram(content, programOf(seed, target));
          writeFileSync.call(fs, target, script);
        }
      }
      return chmodSync.call(fs, file, mode);
    },
  };
  Object.assign(fs, patched);
  return () => {
    Object.assign(fs, { writeFileSync, chmodSync });
  };
}

/**
 * Makes every executable a test writes wait a random 0 to 500 ms before it acts, signal traps included.
 * A program is an executable shell or Node script written with `writeFile` and a mode with an execute bit, or made executable with `chmod`.
 */
export function installStressDelays(seed: number): () => void {
  const uninstall = [installAsync(seed), installSync(seed)];
  syncBuiltinESMExports();
  return () => {
    for (const restore of uninstall.reverse()) restore();
    syncBuiltinESMExports();
  };
}
