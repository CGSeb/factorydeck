import { describe, expect, it } from 'vitest';
import { assertMessage } from './message.ts';
import { type FailedJob, jobFailedMessage } from './job-failed-message.ts';

const FAILED: FailedJob = {
  jobId: 41,
  runId: 90,
  run: 3,
  kind: 'build',
  reference: '12',
  issueTitle: 'Checkout page',
  issueKind: 'feature',
  failure: 'Tests failed',
  runner: 'build-box',
  automatic: false,
  project: 'shop',
};

describe('jobFailedMessage', () => {
  it('names the kind of the job in the title', () => {
    const titles = (['build', 'fix', 'answer', 'changes'] as const).map(
      (kind) => jobFailedMessage({ ...FAILED, kind }).title,
    );
    expect(titles).toEqual([
      'Build failed · #12 Checkout page',
      'Fix failed · #12 Checkout page',
      'Answer failed · #12 Checkout page',
      'Changes failed · #12 Checkout page',
    ]);
  });

  it('shows a tracker key as it is and encodes it with the project in the issue path', () => {
    const message = jobFailedMessage({
      ...FAILED,
      reference: 'ENG-7',
      project: 'shop web',
      issueKind: 'bug',
    });
    expect(message.title).toBe('Build failed · ENG-7 Checkout page');
    expect(message.links[1]).toEqual({
      label: 'Open the issue',
      path: '/bugs/ENG-7?project=shop%20web',
    });
    expect(message.data['issue']).toEqual({
      reference: 'ENG-7',
      title: 'Checkout page',
    });
  });

  it('gives the run, its runner and the failure with its line breaks', () => {
    const message = jobFailedMessage({ ...FAILED, failure: 'One\nTwo' });
    expect(message.lines).toEqual(['One\nTwo', 'Run 3 on build-box']);
    expect(message.data).toEqual({
      jobId: 41,
      runId: 90,
      run: 3,
      kind: 'build',
      issue: { reference: '12', title: 'Checkout page' },
      failure: 'One\nTwo',
      runner: 'build-box',
      automatic: false,
    });
  });

  it('says no reason was given for an empty failure', () => {
    const message = jobFailedMessage({ ...FAILED, failure: '' });
    expect(message.lines[0]).toBe('No reason given.');
    expect(message.data['failure']).toBeNull();
  });

  it('cuts a long title, line and data title, never inside a surrogate pair', () => {
    const head = 'Build failed · #12 ';
    const issueTitle = `${'a'.repeat(198 - head.length)}😀${'b'.repeat(300)}`;
    const failure = `${'c'.repeat(498)}😀d`;
    const message = jobFailedMessage({ ...FAILED, issueTitle, failure });
    expect(message.title).toBe(`${head}${'a'.repeat(198 - head.length)}…`);
    expect(message.lines[0]).toBe(`${'c'.repeat(498)}…`);
    expect(message.data['issue']).toEqual({
      reference: '12',
      title: `${'a'.repeat(198 - head.length)}😀${'b'.repeat(18)}…`,
    });
    expect(() => {
      assertMessage(message);
    }).not.toThrow();
  });

  it('keeps texts at the bounds as they are', () => {
    const head = 'Build failed · #12 ';
    const issueTitle = 'a'.repeat(200 - head.length);
    const failure = 'c'.repeat(500);
    const message = jobFailedMessage({ ...FAILED, issueTitle, failure });
    expect(message.title).toBe(`${head}${issueTitle}`);
    expect(message.lines[0]).toBe(failure);
  });
});
