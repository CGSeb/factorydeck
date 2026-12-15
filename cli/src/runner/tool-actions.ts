import { type PathPlaces, shownPath } from './paths.ts';
import { cut, firstLine, masked } from './texts.ts';

const COMMAND_LENGTH = 160;
const PATTERN_LENGTH = 120;
const MCP_PREFIX = 'mcp__';
const MCP_SEPARATOR = '__';
const LINE_TERMINATOR = /[\n\r\u2028\u2029]/;

type Input = Record<string, unknown>;

function field(input: Input, name: string): string {
  const value = input[name];
  return typeof value === 'string' ? value : '';
}

function short(text: string, length: number): string {
  return cut(masked(text), length);
}

function pathOf(input: Input, name: string, places: PathPlaces): string {
  const value = field(input, name);
  return value === '' ? '' : shownPath(value, places);
}

const PATH_ACTIONS = new Map<string, [string, string]>([
  ['Read', ['Read', 'file_path']],
  ['Edit', ['Edit', 'file_path']],
  ['MultiEdit', ['Edit', 'file_path']],
  ['NotebookEdit', ['Edit', 'notebook_path']],
  ['Write', ['Write', 'file_path']],
]);

const TEXT_ACTIONS = new Map<string, [string, string]>([
  ['Grep', ['Search for', 'pattern']],
  ['Glob', ['Find', 'pattern']],
  ['WebSearch', ['Search the web for', 'query']],
  ['Task', ['Start a subagent:', 'description']],
  ['Agent', ['Start a subagent:', 'description']],
]);

function mcpAction(name: string): string | undefined {
  if (!name.startsWith(MCP_PREFIX)) return undefined;
  const rest = name.slice(MCP_PREFIX.length);
  if (LINE_TERMINATOR.test(rest)) return undefined;
  const split = rest.indexOf(MCP_SEPARATOR, 1);
  const tool = split + MCP_SEPARATOR.length;
  if (split === -1 || tool === rest.length) return undefined;
  return `Use ${rest.slice(0, split)} ${rest.slice(tool)}`;
}

function actionOf(name: string, input: Input, places: PathPlaces): string {
  if (name === 'Bash') {
    return `Run ${short(firstLine(field(input, 'command')), COMMAND_LENGTH)}`;
  }
  const pathAction = PATH_ACTIONS.get(name);
  if (pathAction !== undefined) {
    return `${pathAction[0]} ${pathOf(input, pathAction[1], places)}`;
  }
  const textAction = TEXT_ACTIONS.get(name);
  if (textAction !== undefined) {
    return `${textAction[0]} ${short(field(input, textAction[1]), PATTERN_LENGTH)}`;
  }
  if (name === 'WebFetch') return `Fetch ${field(input, 'url')}`;
  if (name === 'TodoWrite') return 'Update the plan';
  return mcpAction(name) ?? `Use ${name}`;
}

export function toolAction(
  name: string,
  input: Input,
  places: PathPlaces,
): string {
  return actionOf(name, input, places).trimEnd();
}
