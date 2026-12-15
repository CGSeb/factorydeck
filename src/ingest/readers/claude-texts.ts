import type { InputText } from '../../frictions/log-texts.ts';
import { SHELL_TOOLS, toolUsesOf } from '../frictions.ts';
import type { LogRecord } from '../records.ts';

export function callInputs(
  record: LogRecord,
  home: string,
  texts: InputText,
): [string, string][] {
  return toolUsesOf(record).map(({ id, name, input, command }) => [
    id,
    texts(input, SHELL_TOOLS.has(name) ? command : undefined, home),
  ]);
}

const ERROR_TAG_START = /^\s*<tool_use_error>/;
const ERROR_TAG_END = /<\/tool_use_error>\s*$/;

export function withoutErrorTag(text: string): string {
  return text.replace(ERROR_TAG_START, '').replace(ERROR_TAG_END, '');
}

export function hookMessage(entry: unknown): string {
  if (typeof entry !== 'string') return '';
  if (!entry.startsWith('[')) return entry;
  const labelled = entry.indexOf(']: ');
  if (labelled !== -1) return entry.slice(labelled + 3);
  const end = entry.lastIndexOf(']');
  return end === -1 ? entry : entry.slice(end + 1).trimStart();
}
