import { describe, expect, it } from 'vitest';
import { errorLine } from './command.ts';

describe('errorLine', () => {
  it('says a repeated GraphQL error once, without its field paths', () => {
    const stderr =
      'GraphQL: Resource not accessible by integration (search.nodes.0.workflowRun), Resource not accessible by integration (search.nodes.1.workflowRun)\n';

    expect(errorLine(stderr, '')).toBe(
      'GraphQL: Resource not accessible by integration',
    );
  });

  it('keeps the field paths when no GraphQL error is repeated', () => {
    const stderr =
      'GraphQL: Something went wrong, Could not resolve to a Repository (repository)';

    expect(errorLine(stderr, '')).toBe(stderr);
  });

  it('keeps any other line as written, from stdout when stderr is empty', () => {
    expect(errorLine('', 'HTTP 404: Not Found (https://example.com)\n')).toBe(
      'HTTP 404: Not Found (https://example.com)',
    );
  });
});
