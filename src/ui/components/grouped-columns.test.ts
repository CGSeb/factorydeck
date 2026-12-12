import { describe, expect, it } from 'vitest';
import { bugColumns } from '../bugs-view.ts';
import { featureColumns } from '../features-table.ts';
import { jobColumns } from '../jobs-view.ts';
import { sessionColumns } from '../session-list.ts';
import { type GroupColumn, columnClass } from './grouped-columns.ts';

const labels = (columns: readonly GroupColumn[]): string[] =>
  columns.map((column) => column.label);

const figures = (columns: readonly GroupColumn[]): string[] =>
  labels(columns.filter((column) => column.numeric === true));

describe('columnClass', () => {
  it('names the column of a cell', () => {
    expect(columnClass('rounds')).toBe('fd-col-rounds');
    expect(columnClass('rounds', false)).toBe('fd-col-rounds');
  });

  it('marks a missing value, so a card can leave it out', () => {
    expect(columnClass('rounds', true)).toBe('fd-col-rounds fd-missing');
  });
});

describe('the columns of each grouped list', () => {
  it('have no Project column, and no Sessions or Tokens on Features', () => {
    expect(labels(featureColumns())).toEqual([
      'Issue',
      'Split by role',
      'Rounds',
      'Serenity',
      'Last activity',
      'Job',
    ]);
    expect(labels(bugColumns())).toEqual([
      'Bug',
      'Stage',
      'Age',
      'Reproduced',
      'Serenity',
      'Job',
    ]);
    expect(labels(jobColumns())).toEqual([
      'Issue',
      'State',
      'Agent',
      'Runner',
      'Started by',
      'When',
    ]);
  });

  it('show the Agent column of Sessions only with several agents', () => {
    const rest = ['Work item', 'Last activity', 'Duration', 'Tokens'];
    expect(labels(sessionColumns(true))).toEqual(['Title', 'Agent', ...rest]);
    expect(labels(sessionColumns(false))).toEqual(['Title', ...rest]);
  });

  it('start with the title column', () => {
    for (const columns of [
      featureColumns(),
      bugColumns(),
      sessionColumns(true),
      jobColumns(),
    ]) {
      expect(columns[0]?.key).toBe('title');
    }
  });

  it('right-align only the figures', () => {
    expect(figures(featureColumns())).toEqual(['Rounds', 'Serenity']);
    expect(figures(bugColumns())).toEqual(['Serenity']);
    expect(figures(sessionColumns(true))).toEqual(['Tokens']);
    expect(figures(jobColumns())).toEqual([]);
  });
});
