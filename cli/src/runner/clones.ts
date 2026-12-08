import { randomBytes } from 'node:crypto';
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { z } from 'zod';
import { type Workspace, workspaceOf } from './workspace.ts';

export const MEMORY_FILE = 'clones.json';
export const REMEMBERED_ISSUES = 200;

const memorySchema = z.object({
  issues: z.record(
    z.string(),
    z.array(
      z.object({
        clone: z.number().int().positive(),
        at: z.number().finite(),
      }),
    ),
  ),
});

type Memory = z.infer<typeof memorySchema>;

export interface Clone {
  number: number;
  workspace: Workspace;
}

export interface CloneWhere {
  home: string;
  origin: string;
  slug: string;
}

export function cloneWorkspace(where: CloneWhere, number: number): Workspace {
  const first = workspaceOf(where.home, where.origin, where.slug);
  if (number === 1) return first;
  const project = path.join(first.project, `slot-${String(number)}`);
  return { project, repo: path.join(project, 'repo') };
}

async function readMemory(file: string): Promise<Memory> {
  try {
    return memorySchema.parse(JSON.parse(await readFile(file, 'utf8')));
  } catch {
    return { issues: {} };
  }
}

function latest(runs: Memory['issues'][string]): number {
  return Math.max(...runs.map((run) => run.at));
}

function recorded(
  memory: Memory,
  reference: string,
  number: number,
  at: number,
): Memory {
  const runs = (memory.issues[reference] ?? []).filter(
    (run) => run.clone !== number,
  );
  const issues = {
    ...memory.issues,
    [reference]: [...runs, { clone: number, at }],
  };
  const kept = Object.entries(issues)
    .filter(([, list]) => list.length > 0)
    .sort(([, a], [, b]) => latest(b) - latest(a))
    .slice(0, REMEMBERED_ISSUES);
  return { issues: Object.fromEntries(kept) };
}

async function writeMemory(file: string, memory: Memory): Promise<void> {
  const temporary = `${file}.${randomBytes(6).toString('hex')}.tmp`;
  try {
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(temporary, JSON.stringify(memory));
    await rename(temporary, file);
  } catch {
    await rm(temporary, { force: true }).catch(() => undefined);
  }
}

export class ClonePool {
  readonly #slots: number;
  readonly #busy = new Map<string, Set<number>>();
  #turn: Promise<unknown> = Promise.resolve();

  constructor(slots: number) {
    this.#slots = slots;
  }

  take(
    where: CloneWhere,
    reference: string,
    now: number,
  ): Promise<Clone | undefined> {
    const result = this.#turn.then(() => this.#choose(where, reference, now));
    this.#turn = result.catch(() => undefined);
    return result;
  }

  release(slug: string, clone: Clone): void {
    this.#busy.get(slug)?.delete(clone.number);
  }

  async #choose(
    where: CloneWhere,
    reference: string,
    now: number,
  ): Promise<Clone | undefined> {
    const busy = this.#busy.get(where.slug) ?? new Set<number>();
    this.#busy.set(where.slug, busy);
    const file = path.join(
      workspaceOf(where.home, where.origin, where.slug).project,
      MEMORY_FILE,
    );
    const memory = await readMemory(file);
    const free = (number: number): boolean =>
      number >= 1 && number <= this.#slots && !busy.has(number);
    const earlier = (memory.issues[reference] ?? [])
      .filter((run) => free(run.clone))
      .sort((a, b) => b.at - a.at || a.clone - b.clone)[0]?.clone;
    let number = earlier;
    for (let k = 1; number === undefined && k <= this.#slots; k += 1) {
      if (free(k)) number = k;
    }
    if (number === undefined) return undefined;
    busy.add(number);
    await writeMemory(file, recorded(memory, reference, number, now));
    return { number, workspace: cloneWorkspace(where, number) };
  }
}
