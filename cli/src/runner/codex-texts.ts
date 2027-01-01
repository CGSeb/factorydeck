import { cut, firstLine, masked } from './texts.ts';

export const COMMAND_LENGTH = 160;
export const TEXT_LENGTH = 120;
const SHELL_CALL = /^\s*(\S+)\s+-l?c\s+/;
const SPACE = /\s/;
const QUOTES = new Set(["'", '"']);
const DOUBLE_ESCAPED = new Set(['"', '\\', '$', '`']);
const SHELLS = new Set(['bash', 'sh', 'zsh']);

export function short(text: string, length: number): string {
  return cut(masked(firstLine(text)), length);
}

function escapedText(next: string, quote: string): string {
  return quote === '"' && !DOUBLE_ESCAPED.has(next) ? `\\${next}` : next;
}

/** Undoes the shell quoting of the first word, so secrets are masked in the script the shell runs, not in its quoted form. */
function unquoted(text: string): string {
  let word = '';
  let quote = '';
  for (let at = 0; at < text.length; at += 1) {
    const character = text.charAt(at);
    const next = text.charAt(at + 1);
    if (character === '\\' && quote !== "'") {
      word += escapedText(next, quote);
      at += 1;
    } else if (quote !== '') {
      if (character === quote) quote = '';
      else word += character;
    } else if (QUOTES.has(character)) {
      quote = character;
    } else if (character === '$' && QUOTES.has(next)) {
      return text;
    } else if (SPACE.test(character)) {
      return word + text.slice(at);
    } else {
      word += character;
    }
  }
  return quote === '' ? word : text;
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
