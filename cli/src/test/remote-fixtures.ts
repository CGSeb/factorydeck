import { execFileSync } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

function git(args: string[], cwd: string): void {
  execFileSync('git', args, {
    cwd,
    stdio: 'ignore',
    env: {
      ...process.env,
      GIT_CONFIG_GLOBAL: '/dev/null',
      GIT_CONFIG_NOSYSTEM: '1',
    },
  });
}

function commitAndPush(
  root: string,
  work: string,
  remote: { name: string; message: string },
): void {
  git(['add', '.'], work);
  const who = ['-c', 'user.name=Test', '-c', 'user.email=test@example.test'];
  git([...who, 'commit', '--quiet', '-m', remote.message], work);
  const bare = path.join(root, 'remotes', `${remote.name}.git`);
  git(['push', '--quiet', bare, 'HEAD'], work);
}

export function commitTo(
  t: { root: string },
  work: string,
  file: string,
): void {
  execFileSync('sh', ['-c', `echo change > ${file}`], { cwd: work });
  commitAndPush(t.root, work, { name: 'acme/widgets', message: file });
}

export async function commitFiles(
  t: { root: string },
  work: string,
  files: Record<string, string>,
  name = 'acme/widgets',
): Promise<void> {
  for (const [file, content] of Object.entries(files)) {
    await mkdir(path.dirname(path.join(work, file)), { recursive: true });
    await writeFile(path.join(work, file), content);
  }
  commitAndPush(t.root, work, { name, message: 'stack' });
}
