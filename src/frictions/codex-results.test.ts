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
