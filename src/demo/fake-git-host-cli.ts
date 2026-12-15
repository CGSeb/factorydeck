import { compareText } from '../text/compare.ts';
import { appendFileSync, readFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { fakeCliAnswer, withoutHostnameArgs } from './fake-git-host-answer.ts';
import {
  FakeGitHostSchema,
  fakeFactoryAnswer,
  fakeGitHostToken,
} from './fake-git-host.ts';

const given = process.argv.slice(2);
const token = process.env['GH_TOKEN'] ?? process.env['GITLAB_TOKEN'] ?? '';
const tokenMode = token !== '';
const dataPath = tokenMode ? token : fakeGitHostToken(process.cwd());

function readData(): string {
  try {
    return readFileSync(dataPath, 'utf8');
  } catch {
    process.stderr.write(
      tokenMode
        ? 'Bad credentials (HTTP 401)\n'
        : `no fake git host data in ${process.cwd()}\nmore detail on a second line\n`,
    );
    return process.exit(1);
  }
}

const data = FakeGitHostSchema.parse(JSON.parse(readData()));
const root = dirname(dirname(dataPath));

if (data.log !== undefined) {
  appendFileSync(
    data.log,
    `${JSON.stringify({
      args: given,
      cwd: process.cwd(),
      factory:
        fakeFactoryAnswer(data, root, withoutHostnameArgs(given)) !== undefined,
      env: Object.keys(process.env).sort(compareText),
      token,
    })}\n`,
  );
}

const answer = fakeCliAnswer(data, root, given);
if ('hang' in answer) {
  setTimeout(() => undefined, 600_000);
} else if (answer.code === 0) {
  process.stdout.write(answer.stdout);
} else {
  process.stderr.write(answer.stderr);
  process.exit(1);
}
