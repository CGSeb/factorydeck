// @vitest-environment happy-dom
import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import type { Job } from './job-api.ts';
import { finishedJob, runningJob } from './job-fixtures.ts';
import { JobResult } from './JobDetails.tsx';

function withResult(result: string | null, job: Job = finishedJob): Job {
  return { ...job, result };
}

function block(): HTMLElement {
  const section = screen
    .getByRole('heading', { level: 2, name: 'Result' })
    .closest('section');
  if (section === null) throw new Error('No Result block');
  return section;
}

describe('JobResult', () => {
  afterEach(cleanup);

  it('renders a table inside its Table region', () => {
    render(
      <JobResult
        job={withResult(
          '| Issue | Pull request | Score | Outcome |\n| - | - | - | - |\n| #41 | #52 | 92 | merged |',
        )}
      />,
    );
    const region = within(block()).getByRole('region', { name: 'Table' });
    expect(region.getAttribute('tabindex')).toBe('0');
    expect(within(region).getByRole('table')).toBeTruthy();
    expect(within(region).getAllByRole('columnheader')).toHaveLength(4);
  });

  it('shows raw HTML as text', () => {
    render(<JobResult job={withResult('Keep <b>bold</b> and <NNN>.')} />);
    expect(block().textContent).toContain('Keep <b>bold</b> and <NNN>.');
    expect(block().querySelector('b')).toBeNull();
  });

  it('does not make a javascript: link a link', () => {
    render(<JobResult job={withResult('[Run it](javascript:alert(1))')} />);
    expect(within(block()).queryByRole('link')).toBeNull();
    expect(block().textContent).toContain('Run it');
  });

  it('starts the headings at h3 with no gap', () => {
    render(<JobResult job={withResult('## Report\n\n#### Details')} />);
    expect(
      within(block()).getByRole('heading', { level: 3, name: 'Report' }),
    ).toBeTruthy();
    expect(
      within(block()).getByRole('heading', { level: 4, name: 'Details' }),
    ).toBeTruthy();
  });

  it('keeps the paragraphs and single line breaks of a plain result', () => {
    render(
      <JobResult job={withResult('One.\nTwo feat/<NNN>-name.\n\nThree.')} />,
    );
    const paragraphs = block().querySelectorAll('p');
    expect(paragraphs).toHaveLength(2);
    expect(paragraphs[0]?.querySelector('br')).not.toBeNull();
    expect(paragraphs[0]?.textContent).toContain('Two feat/<NNN>-name.');
  });

  it('shows no block for a result of only spaces and line breaks', () => {
    render(<JobResult job={withResult('  \n\n \t\n')} />);
    expect(screen.queryByRole('heading', { name: 'Result' })).toBeNull();
  });

  it('shows no block without a result or before the job ends', () => {
    render(<JobResult job={withResult(null)} />);
    render(<JobResult job={withResult('Done.', runningJob)} />);
    expect(screen.queryByRole('heading', { name: 'Result' })).toBeNull();
  });
});
