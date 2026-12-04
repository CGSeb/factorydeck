import { z } from 'zod';
import { type DockerPlace, docker } from './docker.ts';
import { DOWN_WAIT_MS, removalFailure, removeWithin } from './stack.ts';

const LEFT_STACK = /^fd-run-([0-9]+)$/;
const LIST_FAILURE = 'Could not list the test stacks left behind';
const NO_PROJECT_LIST = 'docker compose ls printed no project list';
const projectsSchema = z.array(z.object({ Name: z.string() }));

function projectNames(stdout: string): string[] | undefined {
  try {
    const parsed = projectsSchema.safeParse(JSON.parse(stdout));
    return parsed.success
      ? parsed.data.map((project) => project.Name)
      : undefined;
  } catch {
    return undefined;
  }
}

export async function removeLeftStacks(
  held: (runId: number) => boolean,
  place: DockerPlace,
  err: (line: string) => void,
): Promise<void> {
  if ((place.env['DOCKER_HOST'] ?? '') !== '') return;
  const args = ['compose', 'ls', '-a', '--format', 'json'];
  const listed = await docker(args, place);
  if (listed.status === 'stopped') return;
  if (listed.status !== 'ok') {
    err(`${LIST_FAILURE}: ${listed.error}`);
    return;
  }
  const names = projectNames(listed.stdout);
  if (names === undefined) {
    err(`${LIST_FAILURE}: ${NO_PROJECT_LIST}`);
    return;
  }
  for (const name of names) {
    const id = LEFT_STACK.exec(name)?.[1];
    if (id === undefined || held(Number(id))) continue;
    if (place.signal.aborted) return;
    const removal = {
      name,
      cwd: place.cwd,
      env: place.env,
      sleep: place.sleep,
    };
    const removed = await removeWithin(removal, DOWN_WAIT_MS, place.signal);
    const reason = removalFailure(removed);
    if (reason !== undefined) {
      err(`${name}: could not remove the test stack: ${reason}`);
    }
  }
}
