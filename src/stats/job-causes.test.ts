import { describe, expect, it } from 'vitest';
import { RUN_CAUSES, causeOf } from './job-causes.ts';

describe('causeOf', () => {
  it.each([
    ['failed', null, 'Not recorded'],
    ['failed', '', 'Not recorded'],
    ['failed', '   ', 'Not recorded'],
    ['failed', 'Could not update the repository: offline', 'Repository'],
    ['failed', 'Could not start the test stack: no image', 'Test stack'],
    ['failed', 'This runner has no Docker daemon', 'Test stack'],
    ['failed', 'The runner was stopped', 'Runner stopped'],
    ['failed', 'The runner was stopped.', 'Other'],
    ['failed', 'This runner cannot run the job kind', 'Runner version'],
    ['failed', 'No adapter for gemini', 'Runner version'],
    ['failed', 'Could not start agent-x: not found', 'Agent'],
    ['failed', 'agent-x exited with code 2', 'Agent'],
    ['failed', 'agent-x exited with code -1', 'Agent'],
    ['failed', 'agent-x was stopped by SIGTERM', 'Agent'],
    ['failed', 'Could not start the thing', 'Other'],
    ['failed', 'Tests failed', 'Other'],
    ['idle', 'No output for 30 minutes', 'No output'],
    ['idle', null, 'No output'],
    ['lost', 'The runner box stopped answering', 'Runner lost'],
    ['lost', null, 'Runner lost'],
  ])('reads %s with %j as %s', (outcome, failure, cause) => {
    expect(causeOf(outcome, failure)).toBe(cause);
  });

  it('applies the first matching rule', () => {
    expect(
      causeOf('failed', 'Could not update: agent exited with code 1'),
    ).toBe('Repository');
    expect(RUN_CAUSES).toEqual([
      'Repository',
      'Test stack',
      'Agent',
      'Runner version',
      'No output',
      'Runner stopped',
      'Runner lost',
      'Not recorded',
      'Other',
    ]);
  });
});
