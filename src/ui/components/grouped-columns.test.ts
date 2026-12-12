import { describe, expect, it } from 'vitest';
import { bugColumns } from '../bugs-view.ts';
import { featureColumns } from '../features-table.ts';
import { jobColumns } from '../jobs-view.ts';
import { sessionColumns } from '../session-list.ts';
import {
  type ShownColumn,
  columnWidth,
  shownColumns,
} from './grouped-columns.ts';

function sum(columns: readonly ShownColumn[]): number {
  return columns.reduce((total, { width }) => total + width, 0);
}

function widths(columns: readonly ShownColumn[]): string[] {
  return columns.map(columnWidth);
}

describe('shownColumns', () => {
  it('keeps every column and its width when none is hidden', () => {
    expect(
      shownColumns([
        { label: 'Name', width: 50 },
        { label: 'Count', width: 50, numeric: true },
      ]),
    ).toEqual([
      { label: 'Name', width: 50, numeric: false },
      { label: 'Count', width: 50, numeric: true },
    ]);
  });

  it('gives the width of every hidden column to the first column', () => {
    expect(
      shownColumns([
        { label: 'Name', width: 40 },
        { label: 'Project', width: 10, shown: false },
        { label: 'Agent', width: 15, shown: false },
        { label: 'Count', width: 35 },
      ]).map(({ label, width }) => [label, width]),
    ).toEqual([
      ['Name', 65],
      ['Count', 35],
    ]);
  });
});

describe('the column widths of each grouped list', () => {
  it('sum to 100 % with or without the optional columns', () => {
    for (const columns of [
      featureColumns(true),
      featureColumns(false),
      bugColumns(true),
      bugColumns(false),
      sessionColumns(true, true),
      sessionColumns(true, false),
      sessionColumns(false, true),
      sessionColumns(false, false),
      jobColumns(true),
      jobColumns(false),
    ]) {
      expect(sum(columns)).toBe(100);
    }
  });

  it('take the mockup widths on Features', () => {
    expect(
      featureColumns(true).map(
        ({ label, width }) => `${label} ${String(width)}`,
      ),
    ).toEqual([
      'Issue 30',
      'Project 8',
      'Split by role 12',
      'Sessions 7',
      'Rounds 7',
      'Serenity 9',
      'Tokens 8',
      'Last activity 10',
      'Job 9',
    ]);
    expect(widths(featureColumns(false))[0]).toBe('38%');
  });

  it('start with the mockup width of the first column on each page', () => {
    expect(widths(bugColumns(true))[0]).toBe('34%');
    expect(widths(sessionColumns(true, true))[0]).toBe('36%');
    expect(widths(jobColumns(true))[0]).toBe('40%');
  });

  it('give a hidden Project or Agent column to the first column', () => {
    expect(widths(bugColumns(false))[0]).toBe('41%');
    expect(widths(jobColumns(false))[0]).toBe('53%');
    expect(widths(sessionColumns(false, true))[0]).toBe('49%');
    expect(widths(sessionColumns(false, false))[0]).toBe('58%');
  });

  it('right-align only the figures', () => {
    const numeric = (columns: readonly ShownColumn[]): string[] =>
      columns.filter((column) => column.numeric).map(({ label }) => label);
    expect(numeric(featureColumns(true))).toEqual([
      'Sessions',
      'Rounds',
      'Serenity',
      'Tokens',
    ]);
    expect(numeric(bugColumns(true))).toEqual(['Serenity', 'Tokens']);
    expect(numeric(sessionColumns(true, true))).toEqual(['Tokens']);
    expect(numeric(jobColumns(true))).toEqual([]);
  });
});
