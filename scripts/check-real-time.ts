import { compareText } from '../src/text/compare.ts';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { parseSync } from 'oxc-parser';
import {
  type AstNode,
  calleeOf,
  children,
  lineAt,
  lineStarts,
  nodeOf,
} from './real-time/ast.ts';
import {
  isTestCall,
  readsClock,
  taintedNames,
  upperBounded,
} from './real-time/bounds.ts';
import { shellSleeps, stringText } from './real-time/shell.ts';
import { inPoll, isFixedWait, promiseTimers } from './real-time/waits.ts';

export const DECLARATION = 'real-time-ok';

const IGNORED_FOLDERS = new Set([
  'node_modules',
  '.git',
  '.claude',
  'dist',
  'coverage',
  'storybook-static',
]);
const TEST_FILE = /\.test\.tsx?$/;
const SOURCE_FILE = /\.tsx?$/;
const HELPER_FOLDERS = [join('src', 'test'), join('cli', 'src', 'test')];
const HARNESS_FILE = /^scripts[\\/][^\\/]*-harness\.ts$/;
const DECLARATION_LINE = new RegExp(`^\\s*${DECLARATION}\\b:?(.*)$`);

const WAIT_INSTEAD =
  'wait for the event or the state the test needs (an awaited promise, vi.waitFor), or move the controlled clock (TestClock, vi.useFakeTimers)';

type Construct = 'wait' | 'sleep' | 'bound';

const ADVICE: Record<Construct, string> = {
  wait: `fixed real wait: ${WAIT_INSTEAD}`,
  sleep: `shell sleep in a fake program: ${WAIT_INSTEAD}; a program that only waits to be killed ends with a final \`sleep n\` or loops`,
  bound:
    'upper bound on real elapsed time: assert the behaviour (a count, a state, an event), or use the controlled clock (TestClock, vi.useFakeTimers)',
};

export interface Finding {
  file: string;
  line: number;
  message: string;
}

interface Found {
  kind: Construct;
  line: number;
  statementLine: number;
}

interface Declaration {
  line: number;
  reason: string;
  used: boolean;
}

interface Context {
  root: AstNode;
  starts: number[];
  imported: Set<string>;
  found: Found[];
}

function boundIn(
  call: AstNode,
  ancestors: AstNode[],
  context: Context,
): number | undefined {
  const matcher = calleeOf(call);
  const property = matcher && nodeOf(matcher, 'property');
  const argument =
    matcher?.type === 'MemberExpression' ? upperBounded(matcher) : undefined;
  if (property === undefined || argument === undefined) return undefined;
  const test = ancestors.findLast(isTestCall);
  return readsClock(argument, taintedNames(test ?? context.root))
    ? property.start
    : undefined;
}

function constructsAt(
  node: AstNode,
  ancestors: AstNode[],
  context: Context,
): { kind: Construct; offset: number }[] {
  const found: { kind: Construct; offset: number }[] = [];
  if (isFixedWait(node, ancestors, context.imported) && !inPoll(ancestors)) {
    found.push({ kind: 'wait', offset: node.start });
  }
  const bound = boundIn(node, ancestors, context);
  if (bound !== undefined) found.push({ kind: 'bound', offset: bound });
  const text = stringText(node);
  for (const index of text === undefined ? [] : shellSleeps(text)) {
    const breaks =
      node.type === 'TemplateLiteral'
        ? (text?.slice(0, index).split('\n').length ?? 1) - 1
        : 0;
    found.push({ kind: 'sleep', offset: node.start + breaks });
  }
  return found;
}

function visit(node: AstNode, ancestors: AstNode[], context: Context): void {
  const statement = [...ancestors, node].findLast((candidate) =>
    /Statement$|Declaration$/.test(candidate.type),
  );
  const statementLine = lineAt(context.starts, (statement ?? node).start);
  for (const { kind, offset } of constructsAt(node, ancestors, context)) {
    const line =
      kind === 'sleep'
        ? lineAt(context.starts, node.start) + offset - node.start
        : lineAt(context.starts, offset);
    context.found.push({ kind, line, statementLine });
  }
  for (const child of children(node))
    visit(child, [...ancestors, node], context);
}

function declarationsIn(
  comments: { type: string; value: string; start: number }[],
  starts: number[],
): Declaration[] {
  return comments.flatMap((comment) => {
    const match = DECLARATION_LINE.exec(comment.value);
    if (comment.type !== 'Line' || match === null) return [];
    return [
      {
        line: lineAt(starts, comment.start),
        reason: (match[1] ?? '').trim(),
        used: false,
      },
    ];
  });
}

function undeclared(
  found: Found[],
  declarations: Declaration[],
  file: string,
): Finding[] {
  return found.flatMap(({ kind, line, statementLine }) => {
    const covering = declarations.filter(
      (declaration) =>
        declaration.line === line ||
        declaration.line === line - 1 ||
        declaration.line === statementLine - 1,
    );
    for (const declaration of covering) declaration.used = true;
    if (covering.length > 0) return [];
    return [
      {
        file,
        line,
        message: `${ADVICE[kind]}. To keep it, declare it with a "// ${DECLARATION}: <why only real time can prove this>" comment on the line above.`,
      },
    ];
  });
}

function declarationProblems(
  declarations: Declaration[],
  file: string,
): Finding[] {
  return declarations.flatMap(({ line, reason, used }) => {
    if (reason === '') {
      return [
        {
          file,
          line,
          message: `\`${DECLARATION}\` declaration without a reason: write why only real time can prove this behaviour.`,
        },
      ];
    }
    if (used) return [];
    return [
      {
        file,
        line,
        message: `\`${DECLARATION}\` declaration matches no fixed real wait, shell sleep or real-time bound on its line or the next: remove it.`,
      },
    ];
  });
}

export function checkSource(file: string, source: string): Finding[] {
  const { program, comments } = parseSync(file, source, {
    lang: file.endsWith('x') ? 'tsx' : 'ts',
  });
  const root: AstNode = { ...program, type: 'Program' };
  const starts = lineStarts(source);
  const context: Context = {
    root,
    starts,
    imported: promiseTimers(root),
    found: [],
  };
  visit(root, [], context);
  const declarations = declarationsIn(comments, starts);
  return [
    ...undeclared(context.found, declarations, file),
    ...declarationProblems(declarations, file),
  ].toSorted((a, b) => a.line - b.line);
}

export function isCheckedFile(path: string): boolean {
  return (
    TEST_FILE.test(path) ||
    HARNESS_FILE.test(path) ||
    (SOURCE_FILE.test(path) &&
      HELPER_FOLDERS.some((folder) => path.startsWith(`${folder}${sep}`)))
  );
}

export function checkRealTime(root: string): Finding[] {
  if (!existsSync(root)) return [];
  return readdirSync(root, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => relative(root, join(entry.parentPath, entry.name)))
    .filter(
      (path) =>
        !path.split(sep).some((part) => IGNORED_FOLDERS.has(part)) &&
        isCheckedFile(path),
    )
    .toSorted(compareText)
    .flatMap((path) =>
      checkSource(path, readFileSync(join(root, path), 'utf8')),
    );
}

export function formatFindings(findings: Finding[]): string {
  return `Tests that depend on real time:\n${findings
    .map(({ file, line, message }) => `${file}:${line}: ${message}`)
    .join('\n')}\n`;
}

if (import.meta.main) {
  const findings = checkRealTime(process.cwd());
  if (findings.length > 0) {
    process.stderr.write(formatFindings(findings));
    process.exit(1);
  }
}
