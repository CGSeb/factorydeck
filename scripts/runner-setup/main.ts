import { writeFile } from 'node:fs/promises';
import { homedir, hostname } from 'node:os';
import { run } from './run.ts';
import { setup } from './setup.ts';

const HOST_HOSTNAME = '/etc/host-hostname';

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
