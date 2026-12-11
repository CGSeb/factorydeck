import { describe, expect, it } from 'vitest';
import {
  showsThreadBar,
  threadAccessibleText,
  threadParts,
  threadTooltip,
} from './thread-tokens.ts';

describe('threadParts', () => {
  it('gives each part its share of the total', () => {
    expect(
      threadParts({ mainThread: 3_000, subAgents: 1_000 }).map(
        ({ key, percent }) => [key, percent],
      ),
    ).toEqual([
      ['main', 75],
      ['sub', 25],
    ]);
  });

  it('leaves out a part of 0', () => {
    expect(
      threadParts({ mainThread: 0, subAgents: 500 }).map(({ key }) => key),
    ).toEqual(['sub']);
    expect(
      threadParts({ mainThread: 500, subAgents: 0 }).map(({ key }) => key),
    ).toEqual(['main']);
  });

  it('draws nothing for a session with 0 tokens', () => {
    expect(threadParts({ mainThread: 0, subAgents: 0 })).toEqual([]);
    expect(showsThreadBar({ mainThread: 0, subAgents: 0 })).toBe(false);
  });
});

describe('thread texts', () => {
  const tokens = { mainThread: 3_000_000, subAgents: 1_210_000 };

  it('writes the tooltip in the token format', () => {
    expect(threadTooltip(tokens)).toBe(
      'Main thread 3.0M tokens · Sub-agents 1.2M tokens',
    );
  });

  it('writes the accessible text with both amounts', () => {
    expect(threadAccessibleText({ mainThread: 950, subAgents: 0 })).toBe(
      'Main thread 950 tokens, sub-agents 0 tokens',
    );
  });
});
