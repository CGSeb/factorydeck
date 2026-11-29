import { SHELL_TOOLS } from '../ingest/frictions.ts';
import { type LogRecord, isObject } from '../ingest/records.ts';
import { type InputText, inputText } from './log-texts.ts';

export function callInputs(
  record: LogRecord,
  home: string,
  texts: InputText = inputText,
): [string, string][] {
  if (record.type !== 'assistant') return [];
  const message = record['message'];
  const content = isObject(message) ? message['content'] : undefined;
  if (!Array.isArray(content)) return [];
  return content.filter(isObject).flatMap((block): [string, string][] => {
    const id = block['id'];
    const name = block['name'];
    if (
      block['type'] !== 'tool_use' ||
      typeof id !== 'string' ||
      typeof name !== 'string'
    ) {
      return [];
    }
    const input = block['input'];
    const command = isObject(input) ? input['command'] : undefined;
    const shell =
      SHELL_TOOLS.has(name) && typeof command === 'string'
        ? command
        : undefined;
    return [[id, texts(input, shell, home)]];
  });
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
