import { type AstNode, listOf, textOf } from './ast.ts';

const SHELL_SLEEP = /(?<![\w./-])sleep\s+(?:\d[\d.]*|\$\{\})/g;
const LOOP_BEFORE = /\b(?:while|until|for)\b/;
const EXEC_BEFORE = /\bexec\s+$/;
const ENDS_THE_PROGRAM = /^[\s'"`;)\\]*$/;
const IN_BACKGROUND = /^\s*&(?!&)/;

function waitsForSomething(
  text: string,
  index: number,
  length: number,
): boolean {
  const before = text.slice(0, index);
  const after = text.slice(index + length);
  return !(
    LOOP_BEFORE.test(before) ||
    EXEC_BEFORE.test(before) ||
    ENDS_THE_PROGRAM.test(after) ||
    IN_BACKGROUND.test(after)
  );
}

export function shellSleeps(text: string): number[] {
  return [...text.matchAll(SHELL_SLEEP)]
    .filter(({ index, 0: matched }) =>
      waitsForSomething(text, index, matched.length),
    )
    .map(({ index }) => index);
}

function cooked(quasi: AstNode): string {
  const { value } = quasi;
  return typeof value === 'object' &&
    value !== null &&
    'cooked' in value &&
    typeof value.cooked === 'string'
    ? value.cooked
    : '';
}

export function stringText(node: AstNode): string | undefined {
  if (node.type === 'Literal') return textOf(node, 'value');
  if (node.type !== 'TemplateLiteral') return undefined;
  return listOf(node, 'quasis').map(cooked).join('${}');
}
