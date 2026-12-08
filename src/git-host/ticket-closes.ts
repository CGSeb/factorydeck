import { parseReference } from '../issues/reference.ts';
import { text } from './parse.ts';

export const MAX_TICKET_CLOSES = 50;

const TEAM_FORM = /^[A-Z][A-Z0-9]{0,9}$/;

function branchKeys(team: string, branch: string): string[] {
  const pattern = new RegExp(`(?<=^|[/_-])${team}-([0-9]+)(?=$|[/_-])`, 'gi');
  return [...branch.matchAll(pattern)].map(
    (match) => `${team}-${match[1] ?? ''}`,
  );
}

function bodyKeys(team: string, body: string): string[] {
  const pattern = new RegExp(
    `(?<![\\w/-])(?:close[sd]?|fix(?:e[sd])?|resolve[sd]?):?[ \\t]+([A-Za-z][A-Za-z0-9]*-[0-9]+)(?!\\w)`,
    'gi',
  );
  return [...body.matchAll(pattern)].flatMap((match) => {
    const key = match[1] ?? '';
    return key.startsWith(`${team}-`) ? [key] : [];
  });
}

export function ticketCloses(
  team: string,
  headBranch: unknown,
  body: unknown,
): string[] {
  const prefix = team.toUpperCase();
  if (!TEAM_FORM.test(prefix)) return [];
  const keys = [
    ...branchKeys(prefix, text(headBranch)),
    ...bodyKeys(prefix, text(body)),
  ].flatMap((key) => parseReference(key) ?? []);
  return [...new Set(keys)].slice(0, MAX_TICKET_CLOSES);
}
