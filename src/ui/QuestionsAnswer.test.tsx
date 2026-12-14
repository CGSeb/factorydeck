// @vitest-environment happy-dom
import { cleanup, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  areaOf,
  blockOf,
  press,
  questionsPage,
  sendAnswer,
  settle,
  shownBlock,
  typeAnswer,
} from '../test/questions-page.tsx';
import { RUNNING_JOB } from './build-fixtures.ts';
import { featureResponse } from './feature-detail-fixtures.ts';
import type { LoadFeature } from './features-api.ts';
import {
  POSTED,
  POSTED_WITH_WARNING,
  needsSpecBug,
  needsSpecFeature,
} from './questions-fixtures.ts';
import { never } from './never.ts';
import { idleFeature } from './without-sessions-fixtures.ts';

afterEach(cleanup);

const COMMENT_URL =
  'https://github.com/example-org/example-app/issues/71#issuecomment-902';

describe('Answering spec questions', () => {
  it('keeps Answer and build disabled while the answer is blank', async () => {
    questionsPage();
    const block = await shownBlock();
    const button = within(block).getByRole<HTMLButtonElement>('button', {
      name: 'Answer and build',
    });
    expect(button.disabled).toBe(true);
    typeAnswer(block, '   \n ');
    expect(button.disabled).toBe(true);
    typeAnswer(block, 'No archived rows.');
    expect(button.disabled).toBe(false);
    expect(areaOf(block).maxLength).toBe(-1);
    expect(areaOf(block).getAttribute('rows')).toBe('8');
  });

  it('reads Sending… and disables the area and the button while it sends', async () => {
    const { answers } = questionsPage({ answer: never });
    const block = await shownBlock();
    typeAnswer(block, 'No archived rows.');
    const button = within(block).getByRole('button', {
      name: 'Answer and build',
    });
    await press(button);
    expect(answers).toEqual([
      {
        key: { project: idleFeature.project, reference: '71' },
        answer: 'No archived rows.',
      },
    ]);
    expect(button.textContent).toBe('Sending…');
    expect(button).toHaveProperty('disabled', true);
    expect(areaOf(block).disabled).toBe(true);
  });

  it('shows the posted answer with its job, Queued in the header, and reloads once', async () => {
    const { reads, loadFeature } = questionsPage({
      features: [needsSpecFeature, { ...idleFeature, job: RUNNING_JOB }],
    });
    const block = await shownBlock();
    expect(loadFeature).toHaveBeenCalledTimes(1);
    typeAnswer(block, 'No archived rows.');
    await press(
      within(block).getByRole('button', { name: 'Answer and build' }),
    );
    const status = within(block).getByRole('status');
    expect(status.textContent).toBe(
      'Answer posted. A job will write it into the spec and build the issue. Open the job',
    );
    const link = within(status).getByRole('link', { name: 'Open the job' });
    expect(link.getAttribute('href')).toBe('/jobs/170');
    expect(document.activeElement).toBe(link);
    expect(screen.queryByRole('textbox')).toBeNull();
    await screen.findByRole('link', { name: 'Building' });
    expect(loadFeature).toHaveBeenCalledTimes(2);
    expect(reads).toHaveLength(1);
    expect(blockOf().textContent).toContain('Answer posted.');
  });

  it('shows Queued from the posted job until the reload arrives', async () => {
    let release: (() => void) | undefined;
    const second = new Promise<void>((resolve) => {
      release = resolve;
    });
    let index = 0;
    const loadFeature = vi.fn<LoadFeature>(async () => {
      index += 1;
      if (index > 1) await second;
      return featureResponse(needsSpecFeature);
    });
    questionsPage({ loadFeature, query: '' });
    const block = await shownBlock();
    typeAnswer(block, 'Yes.');
    await press(
      within(block).getByRole('button', { name: 'Answer and build' }),
    );
    const queued = document.querySelector(
      '.fd-page-header a[href="/jobs/170"]',
    );
    expect(queued?.textContent).toBe('Queued');
    release?.();
  });

  it('shows the labels warning with the posted answer', async () => {
    questionsPage({ answer: () => POSTED_WITH_WARNING });
    const block = await shownBlock();
    typeAnswer(block, 'Yes.');
    await press(
      within(block).getByRole('button', { name: 'Answer and build' }),
    );
    const warning = within(block).getByText(
      'Your answer is posted, but the labels could not be changed: Bad token',
    );
    expect(warning.className).toContain('fd-questions-warning');
  });

  it('shows Answer and fix, then fix the bug, on a bug page', async () => {
    questionsPage({ features: [needsSpecBug], kind: 'bug' });
    const block = await shownBlock();
    typeAnswer(block, 'Yes.');
    await press(within(block).getByRole('button', { name: 'Answer and fix' }));
    expect(within(block).getByRole('status').textContent).toContain(
      'A job will write it into the spec and fix the bug.',
    );
  });

  it('shows the working job in place of the form', async () => {
    questionsPage({ features: [{ ...needsSpecFeature, job: RUNNING_JOB }] });
    const block = await shownBlock();
    expect(screen.queryByRole('textbox')).toBeNull();
    expect(block.textContent).toContain(
      'A job is already working on this issue. Building',
    );
    const link = within(block).getByRole('link', { name: 'Building' });
    expect(link.getAttribute('href')).toBe(`/jobs/${String(RUNNING_JOB.id)}`);
    expect(link.className).toContain('fd-build');
  });

  it('shows the posted state for a 201 whose job already ended', async () => {
    const { loadFeature } = questionsPage({
      answer: () => ({ status: 'posted', jobId: 171, job: null }),
    });
    const block = await sendAnswer();
    const status = within(block).getByRole('status');
    const link = within(status).getByRole('link', { name: 'Open the job' });
    expect(link.getAttribute('href')).toBe('/jobs/171');
    expect(document.activeElement).toBe(link);
    expect(within(block).queryByRole('alert')?.textContent ?? '').toBe('');
    await settle();
    expect(loadFeature).toHaveBeenCalledTimes(2);
  });

  it('shows a refusal under the button, keeps the text and the focus, and reloads nothing', async () => {
    const { loadFeature, reads } = questionsPage({
      answer: () => ({
        status: 'refused',
        message: 'Issue #71 is not waiting for a spec answer',
      }),
    });
    const block = await shownBlock();
    typeAnswer(block, 'Yes.');
    const button = within(block).getByRole('button', {
      name: 'Answer and build',
    });
    button.focus();
    await press(button);
    expect(within(block).getByRole('alert').textContent).toBe(
      'Issue #71 is not waiting for a spec answer',
    );
    expect(areaOf(block).value).toBe('Yes.');
    expect(document.activeElement).toBe(button);
    expect(loadFeature).toHaveBeenCalledTimes(1);
    expect(reads).toHaveLength(1);
  });

  it('links the job of a 409', async () => {
    questionsPage({
      answer: () => ({
        status: 'refused',
        message: 'Issue #71 already has a job',
        jobId: 31,
      }),
    });
    const block = await shownBlock();
    typeAnswer(block, 'Yes.');
    await press(
      within(block).getByRole('button', { name: 'Answer and build' }),
    );
    const alert = within(block).getByRole('alert');
    expect(alert.textContent).toBe('Issue #71 already has a job Open its job');
    expect(
      within(alert)
        .getByRole('link', { name: 'Open its job' })
        .getAttribute('href'),
    ).toBe('/jobs/31');
  });

  it('links a posted answer of a refusal and empties the text area', async () => {
    questionsPage({
      answer: () => ({
        status: 'refused',
        message: 'Database unreachable. Try again in a moment.',
        commentUrl: COMMENT_URL,
      }),
    });
    const block = await shownBlock();
    typeAnswer(block, 'Yes.');
    await press(
      within(block).getByRole('button', { name: 'Answer and build' }),
    );
    const alert = within(block).getByRole('alert');
    const link = within(alert).getByRole('link', { name: 'See your answer ↗' });
    expect(link.getAttribute('href')).toBe(COMMENT_URL);
    expect(areaOf(block).value).toBe('');
  });

  it('keeps the posted message when the next reload moves the stage away', async () => {
    questionsPage({
      features: [needsSpecFeature, idleFeature],
      answer: () => POSTED,
    });
    const block = await shownBlock();
    typeAnswer(block, 'Yes.');
    await press(
      within(block).getByRole('button', { name: 'Answer and build' }),
    );
    await settle();
    expect(blockOf().textContent).toContain('Answer posted.');
  });
});
