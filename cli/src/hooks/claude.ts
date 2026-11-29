import { isOurCommand } from './command.ts';

export const CLAUDE_EVENTS = ['Stop', 'SessionEnd'] as const;

type Json = Record<string, unknown>;

export type Change = 'installed' | 'updated' | 'unchanged';

interface Found {
  group: Json;
  entry: Json;
}

function isObject(value: unknown): value is Json {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function validGroup(group: unknown): boolean {
  if (!isObject(group)) return false;
  const entries = group['hooks'];
  return (
    entries === undefined ||
    (Array.isArray(entries) && entries.every((entry) => isObject(entry)))
  );
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return undefined;
  }
}

export function parseSettings(text: string): Json | undefined {
  if (text.trim() === '') return {};
  const value = parseJson(text);
  if (!isObject(value)) return undefined;
  const hooks = value['hooks'];
  if (hooks === undefined) return value;
  if (!isObject(hooks)) return undefined;
  const valid = CLAUDE_EVENTS.every((event) => {
    const groups = hooks[event];
    return (
      groups === undefined ||
      (Array.isArray(groups) && groups.every((group) => validGroup(group)))
    );
  });
  return valid ? value : undefined;
}

export function settingsText(settings: Json): string {
  return `${JSON.stringify(settings, null, 2)}\n`;
}

function groupsOf(settings: Json, event: string): Json[] {
  const hooks = settings['hooks'];
  const groups = isObject(hooks) ? hooks[event] : undefined;
  return Array.isArray(groups) ? groups.filter((group) => isObject(group)) : [];
}

function entriesOf(group: Json): Json[] {
  const entries = group['hooks'];
  return Array.isArray(entries)
    ? entries.filter((entry) => isObject(entry))
    : [];
}

function isOurs(entry: Json): boolean {
  const command = entry['command'];
  return typeof command === 'string' && isOurCommand(command);
}

function ourEntries(settings: Json, event: string): Found[] {
  return groupsOf(settings, event).flatMap((group) =>
    entriesOf(group)
      .filter((entry) => isOurs(entry))
      .map((entry) => ({ group, entry })),
  );
}

function removeOurs(settings: Json, event: string, keep?: Json): number {
  const hooks = settings['hooks'];
  if (!isObject(hooks)) return 0;
  const groups = hooks[event];
  if (!Array.isArray(groups)) return 0;
  let removed = 0;
  for (let index = groups.length - 1; index >= 0; index -= 1) {
    const group: unknown = groups[index];
    if (!isObject(group) || !Array.isArray(group['hooks'])) continue;
    const entries: unknown[] = group['hooks'];
    const kept = entries.filter(
      (entry) => !isObject(entry) || entry === keep || !isOurs(entry),
    );
    if (kept.length === entries.length) continue;
    removed += entries.length - kept.length;
    if (kept.length === 0) groups.splice(index, 1);
    else group['hooks'] = kept;
  }
  if (removed > 0 && groups.length === 0) Reflect.deleteProperty(hooks, event);
  if (removed > 0 && Object.keys(hooks).length === 0) {
    Reflect.deleteProperty(settings, 'hooks');
  }
  return removed;
}

function hooksObject(settings: Json): Json {
  const hooks = settings['hooks'];
  if (isObject(hooks)) return hooks;
  const created: Json = {};
  settings['hooks'] = created;
  return created;
}

function addGroup(settings: Json, event: string, command: string): void {
  const hooks = hooksObject(settings);
  const group = { hooks: [{ type: 'command', command }] };
  const groups = hooks[event];
  if (Array.isArray(groups)) groups.push(group);
  else hooks[event] = [group];
}

export function installClaude(settings: Json, command: string): Change {
  let added = false;
  let updated = false;
  for (const event of CLAUDE_EVENTS) {
    const [first] = ourEntries(settings, event);
    if (first === undefined) {
      addGroup(settings, event, command);
      added = true;
      continue;
    }
    if (first.entry['command'] !== command) {
      first.entry['command'] = command;
      updated = true;
    }
    if (removeOurs(settings, event, first.entry) > 0) updated = true;
  }
  if (added) return 'installed';
  return updated ? 'updated' : 'unchanged';
}

export function uninstallClaude(settings: Json): boolean {
  let removed = 0;
  for (const event of CLAUDE_EVENTS) removed += removeOurs(settings, event);
  return removed > 0;
}

export function installedClaude(settings: Json): string | undefined {
  for (const event of CLAUDE_EVENTS) {
    const [first] = ourEntries(settings, event);
    const command = first?.entry['command'];
    if (typeof command === 'string') return command;
  }
  return undefined;
}
