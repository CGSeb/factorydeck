import { describe, expect, it } from 'vitest';
import { NO_DETAILS } from './occurrence-types.ts';
import {
  jsonInput,
  occurrenceLines,
  storedReportTexts,
} from './report-occurrences.ts';

const BASE = {
  at: '2026-03-17T08:00:00.000Z',
  role: 'worker',
  workItem: null,
  sessionId: 's-1',
  sessionTitle: 'Fix login',
  shell: false,
  exitCode: null,
};

describe('jsonInput', () => {
  it('keeps an input recorded as JSON', () => {
    expect(jsonInput('{"file_path":"a.ts"}')).toBe('{"file_path":"a.ts"}');
    expect(jsonInput(`{"content":"${'x'.repeat(10)}…`)).toBe(
      `{"content":"${'x'.repeat(10)}…`,
    );
  });

  it('writes a raw string input as a JSON string', () => {
    expect(jsonInput('*** Begin Patch\nx')).toBe('"*** Begin Patch\\nx"');
    expect(jsonInput('a'.repeat(2500))).toBe(`"${'a'.repeat(1999)}…`);
  });
});

describe('occurrenceLines', () => {
  it('fences a raw string input of another tool as JSON', () => {
    const lines = occurrenceLines(
      {
        ...BASE,
        texts: {
          kind: 'tool-error',
          input: '*** Begin Patch\nx',
          output: 'patch failed',
        },
      },
      (at) => at.slice(0, 16),
    );
    expect(lines.join('\n')).toBe(
      [
        '#### 2026-03-17T08:00 · worker · unassigned · Fix login (`s-1`)',
        '',
        '```json\n"*** Begin Patch\\nx"\n```',
        '',
        '```text\npatch failed\n```',
      ].join('\n'),
    );
  });

  it('cuts a stop block message at 2000 characters', () => {
    const lines = occurrenceLines(
      {
        ...BASE,
        texts: {
          kind: 'stop-blocked',
          message: `${'m'.repeat(1500)}\n${'n'.repeat(1500)}`,
        },
      },
      (at) => at.slice(0, 16),
    );
    expect(lines.at(-1)).toBe(
      `\`\`\`text\n${'m'.repeat(1500)}\n${'n'.repeat(499)}…\n\`\`\``,
    );
  });
});

describe('occurrenceLines of a shell error', () => {
  const format = (at: string) => at.slice(0, 16);

  it('cuts the command at 2000 characters and keeps the end of the output', () => {
    const output = [
      ...Array.from({ length: 45 }, (_, index) => `line ${String(index)}`),
      '```',
    ].join('\n');
    const text = occurrenceLines(
      {
        ...BASE,
        shell: true,
        exitCode: 1,
        texts: { kind: 'tool-error', input: 'c'.repeat(2100), output },
      },
      format,
    ).join('\n');
    expect(text).toContain(`\`\`\`bash\n${'c'.repeat(2000)}…\n\`\`\``);
    expect(text).toContain('Exit code 1\n\n````text\nline 6\n');
    expect(text).not.toContain('line 5\n');
  });

  it('cuts an output tail at 4000 characters', () => {
    const text = occurrenceLines(
      {
        ...BASE,
        shell: true,
        texts: {
          kind: 'tool-error',
          input: 'pnpm test',
          output: 'x'.repeat(5000),
        },
      },
      format,
    ).join('\n');
    expect(text).toContain(`\`\`\`text\n…${'x'.repeat(4000)}\n\`\`\``);
  });

  it('writes the exit code before the line of a friction without details', () => {
    const lines = (shell: boolean, exitCode: number | null) =>
      occurrenceLines({ ...BASE, shell, exitCode, texts: null }, format).slice(
        1,
      );
    expect(lines(true, 2)).toEqual(['', 'Exit code 2', '', NO_DETAILS]);
    expect(lines(true, null)).toEqual(['', NO_DETAILS]);
    expect(lines(false, null)).toEqual(['', NO_DETAILS]);
  });
});

describe('storedReportTexts', () => {
  const toolError = {
    kind: 'tool-error',
    shell: false,
    input: 'pnpm test',
    output: 'full output',
    outputHead: 'head',
  } as const;

  it('takes the output of a shell error and the head of another tool, whatever the stored shell', () => {
    expect(storedReportTexts(toolError, true)).toEqual({
      kind: 'tool-error',
      input: 'pnpm test',
      output: 'full output',
    });
    expect(storedReportTexts({ ...toolError, shell: true }, false)).toEqual({
      kind: 'tool-error',
      input: 'pnpm test',
      output: 'head',
    });
    expect(
      storedReportTexts({ ...toolError, outputHead: null }, false),
    ).toMatchObject({ output: 'full output' });
  });

  it('takes the head of a stop block message, or the message without one', () => {
    const stop = {
      kind: 'stop-blocked',
      message: 'all',
      messageHead: 'head',
    } as const;
    expect(storedReportTexts(stop, false)).toEqual({
      kind: 'stop-blocked',
      message: 'head',
    });
    expect(storedReportTexts({ ...stop, messageHead: null }, false)).toEqual({
      kind: 'stop-blocked',
      message: 'all',
    });
  });
});
