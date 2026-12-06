import { z } from 'zod';
import { type DockerPlace, docker } from './docker.ts';
import { DOWN_WAIT_MS, removalFailure, removeWithin } from './stack.ts';
import { STACK_NAME, forgetStack, recordedStacks } from './stack-records.ts';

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

async function listedNames(
  place: DockerPlace,
  err: (line: string) => void,
): Promise<string[] | undefined> {
  const args = ['compose', 'ls', '-a', '--format', 'json'];
  const listed = await docker(args, place);
  if (listed.status === 'stopped') return undefined;
  if (listed.status !== 'ok') {
    err(`${LIST_FAILURE}: ${listed.error}`);
    return undefined;
  }
  const names = projectNames(listed.stdout);
  if (names === undefined) err(`${LIST_FAILURE}: ${NO_PROJECT_LIST}`);
  return names;
}

async function removeLeftStack(
  name: string,
  records: string,
  place: DockerPlace,
  err: (line: string) => void,
): Promise<void> {
  const removal = {
    name,
    cwd: place.cwd,
    env: place.env,
    sleep: place.sleep,
    records,
  };
  const removed = await removeWithin(removal, DOWN_WAIT_MS, place.signal);
  const reason = removalFailure(removed);
  if (reason !== undefined) {
    err(`${name}: could not remove the test stack: ${reason}`);
  }
}

function leftNames(
  names: string[],
  recorded: Set<string>,
  held: (runId: number) => boolean,
): string[] {
  return names.filter((name) => {
    const id = STACK_NAME.exec(name)?.[1];
    return id !== undefined && recorded.has(name) && !held(Number(id));
  });
}

export async function removeLeftStacks(
  held: (runId: number) => boolean,
  records: string,
  place: DockerPlace,
  err: (line: string) => void,
): Promise<void> {
  if ((place.env['DOCKER_HOST'] ?? '') !== '') return;
  const recorded = new Set(await recordedStacks(records));
  if (recorded.size === 0) return;
  const names = await listedNames(place, err);
  if (names === undefined) return;
  for (const name of recorded) {
    if (!names.includes(name)) await forgetStack(records, name);
  }
  for (const name of leftNames(names, recorded, held)) {
    if (place.signal.aborted) return;
    await removeLeftStack(name, records, place, err);
  }
}
