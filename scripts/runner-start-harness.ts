import { spawn } from 'node:child_process';
import {
  mkdir,
  mkdtemp,
  readFile,
  rm,
  symlink,
  writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach } from 'vitest';

const script = path.join(import.meta.dirname, 'runner-start.sh');
const setupMain = path.join(import.meta.dirname, 'runner-setup', 'main.ts');

const stubs: Record<string, string> = {
  factorydeck: [
    'echo "factorydeck $* NAME=${FACTORYDECK_RUNNER_NAME-unset} GH=${GH_TOKEN-unset} GHE=${GH_ENTERPRISE_TOKEN-unset}" >> "$FAKE/calls"',
    'if [ "$1" = runner ]; then echo "$(claude --version 2>/dev/null) | $(codex --version 2>/dev/null)" > "$FAKE/versions"; fi',
    'if [ "$1" = runner ]; then echo "JIRA_EMAIL=${JIRA_EMAIL-unset} JIRA_API_TOKEN=${JIRA_API_TOKEN-unset}" > "$FAKE/jira"; exit "${FAKE_RUNNER_EXIT:-0}"; fi',
  ].join('\n'),
  gh: 'echo "gh $*" >> "$FAKE/calls"; [ "$1" != api ] || echo \'{"id":1,"login":"octo"}\'',
  git: 'echo "git $*" >> "$FAKE/calls"',
  npm: [
    'echo "npm $*" >> "$FAKE/calls"',
    'if [ "$1" = view ]; then',
    '  case "$2" in @anthropic-ai/claude-code) v="${FAKE_CLAUDE_LATEST-2.1.0}" ;; *) v="${FAKE_CODEX_LATEST-0.100.0}" ;; esac',
    '  [ "$v" != offline ] || exit 1',
    '  echo "$v"; exit 0',
    'fi',
    'prev=; for a; do [ "$prev" != --prefix ] || prefix=$a; prev=$a; done',
    'spec="${!#}"; version="${spec##*@}"',
    'case "$spec" in @anthropic-ai/*) program=claude; out="$version (Claude Code)" ;; *) program=codex; out="codex-cli $version" ;; esac',
    'mkdir -p "$prefix/bin"',
    'if [ -n "${FAKE_NPM_HANG-}" ]; then echo partial > "$prefix/bin/$program"; echo $$ > "$FAKE/npm.pid"; exec tail -f /dev/null; fi',
    'printf \'#!/bin/sh\\nif [ "$1" = --version ]; then echo "%s"; exit 0; fi\\necho "%s %s $*" >> "$FAKE/calls"\\n\' "$out" "$program" "$version" > "$prefix/bin/$program"',
    'chmod +x "$prefix/bin/$program"',
  ].join('\n'),
  claude: cli('claude', '2.1.0 (Claude Code)'),
  codex: cli('codex', 'codex-cli 0.100.0'),
};

export function cli(program: string, output: string): string {
  return [
    `if [ "$1" = --version ]; then echo '${output}'; exit 0; fi`,
    `echo "${program} ${output} $*" >> "$FAKE/calls"`,
  ].join('\n');
}

export let fake = '';

export function startTest(): void {
  beforeEach(async () => {
    fake = await mkdtemp(path.join(tmpdir(), 'runner-start-'));
    const bin = path.join(fake, 'bin');
    await mkdir(bin);
    await mkdir(path.join(fake, 'home'));
    for (const [name, body] of Object.entries(stubs)) {
      await writeFile(path.join(bin, name), `#!/bin/bash\n${body}\n`, {
        mode: 0o755,
      });
    }
    const copy = (await readFile(script, 'utf8')).replace(
      /^setup=.*$/m,
      `setup=${setupMain}`,
    );
    await writeFile(path.join(fake, 'runner-start'), copy, { mode: 0o755 });
    await writeFile(path.join(fake, 'calls'), '');
    await symlink(process.execPath, path.join(bin, 'node'));
  });

  afterEach(async () => {
    await rm(fake, { recursive: true, force: true });
  });
}

export interface Run {
  code: number | null;
  stdout: string;
  stderr: string;
  calls: string[];
}

export async function calls(): Promise<string[]> {
  return (await readFile(path.join(fake, 'calls'), 'utf8'))
    .split('\n')
    .filter(Boolean)
    .map((line) => line.replaceAll(fake, '<fake>'));
}

export async function start(
  args: string[],
  env: Record<string, string>,
): Promise<Run> {
  const child = spawn(path.join(fake, 'runner-start'), args, {
    env: startEnv(env),
  });
  let stdout = '';
  let stderr = '';
  child.stdout.on('data', (chunk: Buffer) => (stdout += chunk.toString()));
  child.stderr.on('data', (chunk: Buffer) => (stderr += chunk.toString()));
  const code = await new Promise<number | null>((resolve) =>
    child.on('close', resolve),
  );
  for (let i = 0; i < 100; i += 1) {
    const found = await calls();
    if (
      code !== 0 ||
      found.some((line) => line.startsWith('factorydeck push'))
    ) {
      break;
    }
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  return { code, stdout, stderr, calls: await calls() };
}

export const ENV = {
  FACTORYDECK_URL: 'https://deck.example.test',
  FACTORYDECK_RUNNER_TOKEN: 'fdr_example-token',
  FACTORYDECK_RUNNER_NAME: 'box-1',
};

export async function versions(): Promise<string> {
  return (await readFile(path.join(fake, 'versions'), 'utf8')).trim();
}

export function startEnv(env: Record<string, string>): Record<string, string> {
  return {
    PATH: [path.join(fake, 'bin'), '/usr/bin', '/bin'].join(':'),
    HOME: path.join(fake, 'home'),
    FAKE: fake,
    ...env,
  };
}
