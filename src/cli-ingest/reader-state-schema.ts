import { z } from 'zod';
import { MAX_READER_STATE_BYTES, type ReaderState } from './batch.ts';
import { NUL_CHARACTER } from './friction-schema.ts';

const LONE_SURROGATE = /\p{Cs}/u;

function jsonbTextError(text: string): string | undefined {
  if (text.includes('\0')) return NUL_CHARACTER;
  return LONE_SURROGATE.test(text) ? 'Text is not valid Unicode' : undefined;
}

function unstorableInJsonb(value: unknown): string | undefined {
  const pending: unknown[] = [value];
  while (pending.length > 0) {
    const item = pending.pop();
    const error = typeof item === 'string' ? jsonbTextError(item) : undefined;
    if (error !== undefined) return error;
    if (typeof item === 'object' && item !== null) {
      const entries: [string, unknown][] = Object.entries(item);
      pending.push(...entries.flat());
    }
  }
  return undefined;
}

function serialised(value: unknown): string | undefined {
  try {
    const text: unknown = JSON.stringify(value);
    return typeof text === 'string' ? text : undefined;
  } catch {
    return undefined;
  }
}

export const readerStateSchema = z
  .custom<ReaderState>(
    (value) => value !== undefined,
    'Expected a JSON value, null allowed',
  )
  .superRefine((value, context) => {
    const json = serialised(value);
    if (json === undefined) {
      context.addIssue({
        code: 'custom',
        message: 'readerState cannot be serialised as JSON',
      });
    } else if (
      new TextEncoder().encode(json).byteLength > MAX_READER_STATE_BYTES
    ) {
      context.addIssue({
        code: 'custom',
        message: `readerState is over ${MAX_READER_STATE_BYTES} bytes`,
      });
    } else {
      const message = unstorableInJsonb(value);
      if (message !== undefined) context.addIssue({ code: 'custom', message });
    }
  });
