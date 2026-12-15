import { describe, expect, it } from 'vitest';
import { withoutOutputHeader } from './codex-results.ts';

describe('withoutOutputHeader', () => {
  it('leaves out the header Codex writes before a command output', () => {
    expect(
      withoutOutputHeader(
        'Chunk ID: 4f2a\nWall time: 1.2 seconds\nProcess exited with code 1\nOriginal token count: 40\nOutput:\nsrc/a.ts: 2 problems\nWall time: kept in the body',
      ),
    ).toBe('src/a.ts: 2 problems\nWall time: kept in the body');
  });
});

describe('the header lines withoutOutputHeader leaves out', () => {
  const LONG = 10_000;

  it.each([
    'Exit code: 0',
    '  Exit code -1  ',
    'Process exited with code 2',
    'Original token count: 12',
    'Output:',
    'Wall time: ',
    'Chunk ID: ',
    '\tWall time: 0.5 seconds \r',
    'Chunk ID: 4f2a\u2028',
  ])('leaves out %j', (line) => {
    expect(withoutOutputHeader(`${line}\nbody`)).toBe('body');
  });

  it.each([
    'Wall time:',
    'Chunk ID:',
    'Exit code: x',
    'Output: x',
    'Wall time: a\rb',
    'Chunk ID: a\u2028b',
    `Exit code: 1${' '.repeat(LONG)}x`,
    `${' '.repeat(LONG)}Output:${' '.repeat(LONG)}x`,
    `Wall time: ${' '.repeat(LONG)}\rx`,
  ])('keeps %j', (line) => {
    expect(withoutOutputHeader(`${line}\nbody`)).toBe(`${line}\nbody`);
  });
});
