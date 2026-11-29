export const MARKER_ROLE_GROUP = 'role';

export const GROUPS_UNREADABLE = 'Its capture groups could not be read';
export const NAMED_GROUP = `The only named group allowed is "${MARKER_ROLE_GROUP}"`;
export const ROLE_GROUP_MARKER_ONLY = `Only a marker rule may have a "${MARKER_ROLE_GROUP}" group`;

export function captureGroups(pattern: RegExp): number {
  return (new RegExp(`${pattern.source}|`).exec('')?.length ?? 1) - 1;
}

interface Group {
  name: string | undefined;
}

function groupAt(source: string, index: number): Group | undefined {
  if (source[index + 1] !== '?') return { name: undefined };
  const named = /^\?<([A-Za-z_$][\w$]*)>/.exec(source.slice(index + 1));
  return named === null ? undefined : { name: named[1] };
}

function groupsOf(source: string): Group[] {
  const groups: Group[] = [];
  let inClass = false;
  for (let index = 0; index < source.length; index += 1) {
    const char = source[index];
    if (char === '\\') index += 1;
    else if (inClass) inClass = char !== ']';
    else if (char === '[') inClass = true;
    else if (char === '(') {
      const group = groupAt(source, index);
      if (group !== undefined) groups.push(group);
    }
  }
  return groups;
}

export function groupsProblem(
  pattern: RegExp,
  marker: boolean,
): string | undefined {
  const groups = groupsOf(pattern.source);
  if (groups.length !== captureGroups(pattern)) return GROUPS_UNREADABLE;
  const counted = marker
    ? groups.filter((group) => group.name === undefined)
    : groups;
  if (counted.length !== 1) {
    const what = marker ? 'unnamed capture group' : 'capture group';
    return `Needs exactly one ${what}, found ${String(counted.length)}`;
  }
  const named = groups.find(
    (group) =>
      group.name !== undefined && !(marker && group.name === MARKER_ROLE_GROUP),
  );
  if (named === undefined) return undefined;
  return named.name === MARKER_ROLE_GROUP
    ? ROLE_GROUP_MARKER_ONLY
    : NAMED_GROUP;
}

export function markerCapture(pattern: RegExp): number {
  return (
    groupsOf(pattern.source).findIndex((group) => group.name === undefined) + 1
  );
}
