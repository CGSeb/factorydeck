import { spawn } from 'node:child_process';
import { writeFile } from 'node:fs/promises';
import { homedir, hostname } from 'node:os';
import type { CommandResult, Run } from './context.ts';
import { setup } from './setup.ts';

const HOST_HOSTNAME = '/etc/host-hostname';

const run: Run = (program, args, options = {}) =>
  new Promise<CommandResult>((resolve) => {
    const child = spawn(program, args, {
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    let stdout = '';
    let stderr = '';
    let timedOut = false;
    const timer =
      options.timeoutMs === undefined
        ? undefined
        : setTimeout(() => {
            timedOut = true;
            child.kill('SIGKILL');
          }, options.timeoutMs);
    child.stdout.on('data', (chunk: Buffer) => (stdout += chunk.toString()));
    child.stderr.on('data', (chunk: Buffer) => (stderr += chunk.toString()));
    child.stdin.on('error', () => undefined);
    child.stdin.end(options.input);
    child.once('error', (error: NodeJS.ErrnoException) => {
      clearTimeout(timer);
      resolve({
        failure:
          error.code === 'ENOENT' ? `${program} was not found` : error.message,
      });
    });
    child.once('close', (code) => {
      clearTimeout(timer);
      if (timedOut) {
        const seconds = String(Math.round((options.timeoutMs ?? 0) / 1000));
        resolve({ failure: `timed out after ${seconds} seconds` });
      } else resolve({ code: code ?? 1, stdout, stderr });
    });
  });

const [planFile, ...args] = process.argv.slice(2);
if (planFile === undefined) {
  process.stderr.write('Usage: main.ts <plan file> [runner start arguments]\n');
  process.exit(2);
}
const result = await setup(args, {
  env: process.env,
  home: homedir(),
  hostname: hostname(),
  hostHostnameFile: HOST_HOSTNAME,
  run,
  out: (line) => process.stdout.write(`${line}\n`),
  err: (line) => process.stderr.write(`${line}\n`),
  now: () => Date.now(),
});
if ('plan' in result) {
  await writeFile(planFile, result.plan.map((item) => `${item}\0`).join(''));
}
process.exitCode = result.code;
