import { cut, firstLine, masked } from './texts.ts';

export const COMMAND_LENGTH = 160;
export const TEXT_LENGTH = 120;
const SHELL_CALL = /^\s*(\S+)\s+-l?c\s+/;
const SHELLS = new Set(['bash', 'sh', 'zsh']);

export function short(text: string, length: number): string {
  return cut(masked(firstLine(text)), length);
}

function unquoted(text: string): string {
  const first = text.at(0);
  if (text.length >= 2 && (first === "'" || first === '"')) {
    if (text.endsWith(first)) return text.slice(1, -1);
  }
  return text;
}

function wrappedScript(command: string): string | undefined {
  const call = SHELL_CALL.exec(command);
  const program = call?.[1];
  if (call === null || program === undefined) return undefined;
  const name = program.slice(program.lastIndexOf('/') + 1);
  return SHELLS.has(name) ? command.slice(call[0].length) : undefined;
}

export function shownCommand(command: string): string {
  const wrapped = wrappedScript(command);
  const inner = wrapped === undefined ? command : unquoted(wrapped.trim());
  return short(inner, COMMAND_LENGTH);
}

export function taskName(agentPath: string): string {
  return short(agentPath.slice(agentPath.lastIndexOf('/') + 1), TEXT_LENGTH);
}
