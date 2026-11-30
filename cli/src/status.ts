import type { Context } from './context.ts';
import { type ServerEntry, readCredentials } from './credentials.ts';
import { credentialsPath, homeFile } from './home.ts';
import { hooksLine } from './hooks/hooks.ts';
import { type Answer, request } from './http.ts';
import { lockHeld } from './push/lock.ts';
import { type PushState, readState } from './push/state.ts';
import { scheduleLine } from './schedule/schedule.ts';

const OK = 'ok';

export function statusResult(answer: Answer): string {
  if (!answer.reached || answer.status === 503) return 'unreachable';
  if (answer.status === 200) return OK;
  if (answer.status === 401) return 'token refused';
  return `unexpected answer (HTTP ${answer.status})`;
}

async function check(
  origin: string,
  entry: ServerEntry,
  context: Context,
): Promise<string[]> {
  const answer = await request(context, `${origin}/api/cli/me`, {
    method: 'GET',
    token: entry.token,
  });
  return [
    origin,
    `${entry.account.name} ${entry.account.email}`,
    entry.machine,
    statusResult(answer),
  ];
}

export function formatRows(rows: string[][], terminal: boolean): string[] {
  const widths = (rows[0] ?? []).map((_, column) =>
    Math.max(...rows.map((row) => Array.from(row[column] ?? '').length)),
  );
  return rows.map((row) =>
    row
      .map((cell, column) =>
        terminal && column < row.length - 1
          ? cell + ' '.repeat((widths[column] ?? 0) - Array.from(cell).length)
          : cell,
      )
      .join('  '),
  );
}

function selected(
  servers: Record<string, ServerEntry>,
  only: string | undefined,
): [string, ServerEntry][] {
  return Object.entries(servers)
    .filter(([origin]) => only === undefined || origin === only)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
}

function two(value: number): string {
  return String(value).padStart(2, '0');
}

export function localMinute(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  const day = `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;
  return `${day} ${two(date.getHours())}:${two(date.getMinutes())}`;
}

async function pushResult(
  lastPush: NonNullable<PushState['lastPush']>,
  context: Context,
): Promise<string> {
  if (lastPush.exitCode === 0) return OK;
  if (
    lastPush.exitCode === null &&
    (await lockHeld(homeFile(context, 'push.lock')))
  ) {
    return 'running';
  }
  return `failed (see ${homeFile(context, 'push.log')})`;
}

export async function lastPushLine(context: Context): Promise<string> {
  const { lastPush } = await readState(homeFile(context, 'state.json'));
  if (lastPush === null) return 'Last push: never';
  const result = await pushResult(lastPush, context);
  return `Last push: ${localMinute(lastPush.startedAt)}, ${result}`;
}

async function machineLines(context: Context): Promise<void> {
  context.output.out(await hooksLine(context));
  context.output.out(await scheduleLine(context));
  context.output.out(await lastPushLine(context));
}

export async function status(
  only: string | undefined,
  context: Context,
): Promise<number> {
  const { servers } = await readCredentials(credentialsPath(context));
  const entries = selected(servers, only);
  if (entries.length === 0) {
    context.output.out(
      only === undefined
        ? 'Not logged in. Run factorydeck login <url>.'
        : `Not logged in to ${only}.`,
    );
    await machineLines(context);
    return 0;
  }
  const rows = await Promise.all(
    entries.map(([origin, entry]) => check(origin, entry, context)),
  );
  for (const line of formatRows(rows, context.output.terminal)) {
    context.output.out(line);
  }
  await machineLines(context);
  return rows.every((row) => row[3] === OK) ? 0 : 1;
}
