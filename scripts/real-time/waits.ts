import {
  type AstNode,
  calleeOf,
  isFunction,
  listOf,
  nameOf,
  nodeOf,
  some,
  textOf,
} from './ast.ts';

const TIMER_MODULES = new Set(['node:timers/promises', 'timers/promises']);

export function promiseTimers(program: AstNode): Set<string> {
  const names = new Set<string>();
  for (const statement of listOf(program, 'body')) {
    const source = textOf(nodeOf(statement, 'source') ?? statement, 'value');
    if (
      statement.type !== 'ImportDeclaration' ||
      !TIMER_MODULES.has(source ?? '')
    ) {
      continue;
    }
    for (const specifier of listOf(statement, 'specifiers')) {
      const local = nameOf(nodeOf(specifier, 'local'));
      const imported = nameOf(nodeOf(specifier, 'imported'));
      if (imported === 'setTimeout' && local !== undefined) names.add(local);
      if (
        specifier.type === 'ImportNamespaceSpecifier' &&
        local !== undefined
      ) {
        names.add(`${local}.`);
      }
    }
  }
  return names;
}

function isPromiseConstructor(node: AstNode): boolean {
  return (
    node.type === 'NewExpression' &&
    nameOf(nodeOf(node, 'callee')) === 'Promise'
  );
}

function resolversAmong(ancestors: AstNode[]): Set<string> {
  const names = new Set<string>();
  for (const ancestor of ancestors.filter(isPromiseConstructor)) {
    const [executor] = listOf(ancestor, 'arguments');
    const [first] = executor === undefined ? [] : listOf(executor, 'params');
    const name = nameOf(first);
    if (isFunction(executor) && name !== undefined) names.add(name);
  }
  return names;
}

const isZero = (node: AstNode | undefined): boolean =>
  node?.type === 'Literal' && node.value === 0;

function timerName(callee: AstNode | undefined): string | undefined {
  if (callee?.type === 'MemberExpression') {
    return nameOf(nodeOf(callee, 'property'));
  }
  return nameOf(callee);
}

function resolvesLater(callback: AstNode, ancestors: AstNode[]): boolean {
  const resolvers = resolversAmong(ancestors);
  const resolves = (node: AstNode): boolean =>
    resolvers.has(nameOf(calleeOf(node)) ?? '');
  return (
    resolvers.has(nameOf(callback) ?? '') ||
    (isFunction(callback) && some(callback, resolves, true))
  );
}

function isNamespaceTimer(
  callee: AstNode | undefined,
  name: string,
  imported: Set<string>,
): boolean {
  if (name !== 'setTimeout' || callee?.type !== 'MemberExpression') {
    return false;
  }
  const owner = nameOf(nodeOf(callee, 'object'));
  return owner !== undefined && imported.has(`${owner}.`);
}

export function isFixedWait(
  call: AstNode,
  ancestors: AstNode[],
  imported: Set<string>,
): boolean {
  const callee = calleeOf(call);
  const [callback, delay] = listOf(call, 'arguments');
  const name = timerName(callee);
  if (name === undefined) return false;
  if (callee?.type === 'Identifier' && imported.has(name)) {
    return !isZero(callback);
  }
  if (isNamespaceTimer(callee, name, imported)) return !isZero(callback);
  if (name !== 'setTimeout' || callback === undefined || isZero(delay)) {
    return false;
  }
  return resolvesLater(callback, ancestors);
}

const isExit = (node: AstNode): boolean =>
  node.type === 'ReturnStatement' || node.type === 'BreakStatement';
const isQuestion = (node: AstNode): boolean =>
  node.type === 'CallExpression' || node.type === 'AwaitExpression';

function checksAgain(loop: AstNode): boolean {
  const test = nodeOf(loop, 'test');
  const body = nodeOf(loop, 'body');
  return (
    test === undefined ||
    some(test, isQuestion, true) ||
    (body !== undefined && some(body, isExit, false))
  );
}

function isPollLoop(node: AstNode): boolean {
  return (
    node.type === 'WhileStatement' ||
    node.type === 'DoWhileStatement' ||
    (node.type === 'ForStatement' && checksAgain(node))
  );
}

function isExecutor(node: AstNode, parent: AstNode | undefined): boolean {
  return (
    parent !== undefined && isPromiseConstructor(parent) && isFunction(node)
  );
}

export function inPoll(ancestors: AstNode[]): boolean {
  for (let index = ancestors.length - 1; index >= 0; index -= 1) {
    const node = ancestors[index];
    if (node === undefined) return false;
    if (isPollLoop(node)) return true;
    if (isFunction(node) && !isExecutor(node, ancestors[index - 1])) {
      return false;
    }
  }
  return false;
}
