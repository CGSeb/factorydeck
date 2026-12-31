import { writeFile } from 'node:fs/promises';
import { constants, homedir, hostname } from 'node:os';
import { run, stopRunning } from './run.ts';
import { setup } from './setup.ts';

const HOST_HOSTNAME = '/etc/host-hostname';

const [planFile, ...args] = process.argv.slice(2);
if (planFile === undefined) {
  process.stderr.write('Usage: main.ts <plan file> [runner start arguments]\n');
  process.exit(2);
}
for (const signal of ['SIGTERM', 'SIGINT', 'SIGHUP'] as const) {
  process.once(signal, () => {
    stopRunning();
    process.exit(128 + constants.signals[signal]);
  });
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
