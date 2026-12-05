import {
  type AstNode,
  calleeOf,
  children,
  listOf,
  nameOf,
  nodeOf,
  some,
} from './ast.ts';

export function isClockRead(node: AstNode): boolean {
  const callee = calleeOf(node);
  if (callee?.type !== 'MemberExpression') return false;
  const owner = nameOf(nodeOf(callee, 'object'));
  return (
    nameOf(nodeOf(callee, 'property')) === 'now' &&
    (owner === 'Date' || owner === 'performance')
  );
}

function rootCallee(node: AstNode): AstNode | undefined {
  let callee = calleeOf(node);
  while (callee !== undefined && callee.type !== 'Identifier') {
    const next =
      callee.type === 'CallExpression'
        ? calleeOf(callee)
        : nodeOf(callee, 'object');
    callee = next;
  }
  return callee;
}

export function isTestCall(node: AstNode): boolean {
  const name = nameOf(rootCallee(node));
  return name === 'it' || name === 'test';
}

interface Assignment {
  name: string;
  value: AstNode;
}

function assignmentsIn(node: AstNode): Assignment[] {
  const declared = node.type === 'VariableDeclarator';
  const name = nameOf(nodeOf(node, declared ? 'id' : 'left'));
  const value = nodeOf(node, declared ? 'init' : 'right');
  const own =
    (declared || node.type === 'AssignmentExpression') &&
    name !== undefined &&
    value !== undefined
      ? [{ name, value }]
      : [];
  return [...own, ...children(node).flatMap(assignmentsIn)];
}

export function readsClock(node: AstNode, tainted: Set<string>): boolean {
  return some(
    node,
    (inner) =>
      isClockRead(inner) ||
      (inner.type === 'Identifier' && tainted.has(nameOf(inner) ?? '')),
    false,
  );
}

export function taintedNames(scope: AstNode): Set<string> {
  const tainted = new Set<string>();
  const assignments = assignmentsIn(scope);
  let grown = true;
  while (grown) {
    grown = false;
    for (const { name, value } of assignments) {
      if (!tainted.has(name) && readsClock(value, tainted)) {
        tainted.add(name);
        grown = true;
      }
    }
  }
  return tainted;
}

const LESS = new Set(['toBeLessThan', 'toBeLessThanOrEqual']);
const GREATER = new Set(['toBeGreaterThan', 'toBeGreaterThanOrEqual']);

export function upperBounded(matcher: AstNode): AstNode | undefined {
  let negated = false;
  let current = nodeOf(matcher, 'object');
  while (current?.type === 'MemberExpression') {
    if (nameOf(nodeOf(current, 'property')) === 'not') negated = !negated;
    current = nodeOf(current, 'object');
  }
  const name = nameOf(nodeOf(matcher, 'property')) ?? '';
  const upper = negated ? GREATER.has(name) : LESS.has(name);
  if (!upper || current === undefined) return undefined;
  if (nameOf(calleeOf(current)) !== 'expect') return undefined;
  return listOf(current, 'arguments')[0];
}
