export interface AstNode {
  type: string;
  start: number;
  end: number;
  [key: string]: unknown;
}

export const isNode = (value: unknown): value is AstNode =>
  typeof value === 'object' &&
  value !== null &&
  'type' in value &&
  typeof value.type === 'string';

export const nodeOf = (node: AstNode, key: string): AstNode | undefined => {
  const value = node[key];
  return isNode(value) ? value : undefined;
};

export const listOf = (node: AstNode, key: string): AstNode[] => {
  const value = node[key];
  return Array.isArray(value) ? value.filter(isNode) : [];
};

export const textOf = (node: AstNode, key: string): string | undefined => {
  const value = node[key];
  return typeof value === 'string' ? value : undefined;
};

export const nameOf = (node: AstNode | undefined): string | undefined =>
  node?.type === 'Identifier' ? textOf(node, 'name') : undefined;

export function children(node: AstNode): AstNode[] {
  return Object.values(node).flatMap((value) => {
    if (Array.isArray(value)) return value.filter(isNode);
    return isNode(value) ? [value] : [];
  });
}

const FUNCTIONS = new Set([
  'ArrowFunctionExpression',
  'FunctionExpression',
  'FunctionDeclaration',
]);

export const isFunction = (node: AstNode | undefined): node is AstNode =>
  node !== undefined && FUNCTIONS.has(node.type);

export function some(
  node: AstNode,
  test: (node: AstNode) => boolean,
  intoFunctions: boolean,
): boolean {
  if (test(node)) return true;
  if (!intoFunctions && isFunction(node)) return false;
  return children(node).some((child) => some(child, test, intoFunctions));
}

export const calleeOf = (node: AstNode): AstNode | undefined =>
  node.type === 'CallExpression' ? nodeOf(node, 'callee') : undefined;

export function lineStarts(source: string): number[] {
  const starts = [0];
  for (let index = 0; index < source.length; index += 1) {
    if (source[index] === '\n') starts.push(index + 1);
  }
  return starts;
}

export function lineAt(starts: number[], offset: number): number {
  let low = 0;
  let high = starts.length - 1;
  while (low < high) {
    const middle = Math.ceil((low + high) / 2);
    if ((starts[middle] ?? 0) <= offset) low = middle;
    else high = middle - 1;
  }
  return low + 1;
}
