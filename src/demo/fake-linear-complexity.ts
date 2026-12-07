export const LINEAR_MAX_COMPLEXITY = 10_000;

const DEFAULT_FIRST = 50;

interface Cursor {
  tokens: string[];
  at: number;
  variables: Record<string, unknown>;
}

function skipParens(cursor: Cursor): string[] {
  const inside: string[] = [];
  let depth = 0;
  do {
    const token = cursor.tokens[cursor.at++];
    if (token === undefined) break;
    if (token === '(') depth += 1;
    else if (token === ')') depth -= 1;
    else inside.push(token);
  } while (depth > 0);
  return inside;
}

function skipDirectives(cursor: Cursor): void {
  while (cursor.tokens[cursor.at] === '@') {
    cursor.at += 2;
    if (cursor.tokens[cursor.at] === '(') skipParens(cursor);
  }
}

function firstOf(
  args: string[],
  variables: Record<string, unknown>,
): number | undefined {
  const at = args.indexOf('first');
  if (at === -1 || args[at + 1] !== ':') return undefined;
  const value = args[at + 2] ?? '';
  const resolved = value.startsWith('$')
    ? variables[value.slice(1)]
    : Number(value);
  return typeof resolved === 'number' && resolved > 0 ? resolved : undefined;
}

const sum = (costs: Map<string, number>) =>
  [...costs.values()].reduce((total, cost) => total + cost, 0);

function selectionCosts(cursor: Cursor): Map<string, number> {
  const costs = new Map<string, number>();
  cursor.at += 1;
  while (cursor.at < cursor.tokens.length && cursor.tokens[cursor.at] !== '}') {
    const name = cursor.tokens[cursor.at++] ?? '';
    const args = cursor.tokens[cursor.at] === '(' ? skipParens(cursor) : [];
    skipDirectives(cursor);
    if (cursor.tokens[cursor.at] !== '{') {
      costs.set(name, 0.1);
      continue;
    }
    const children = selectionCosts(cursor);
    const nodes = children.get('nodes');
    const first =
      nodes === undefined
        ? 1
        : (firstOf(args, cursor.variables) ?? DEFAULT_FIRST);
    costs.set(name, 1 + sum(children) + (first - 1) * (nodes ?? 0));
  }
  cursor.at += 1;
  return costs;
}

export function linearComplexity(
  query: string,
  variables: Record<string, unknown>,
): number {
  const tokens: string[] = query.match(/\$?\w+|"[^"]*"|[{}():!@,[\]=]/g) ?? [];
  const cursor: Cursor = { tokens, at: tokens.indexOf('{'), variables };
  if (cursor.at === -1) return 0;
  return Math.round(sum(selectionCosts(cursor)) * 10) / 10;
}
