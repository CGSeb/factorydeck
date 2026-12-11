import { describe, expect, it } from 'vitest';
import {
  allIssuesText,
  noIssueInText,
  overviewStageOf,
  runningJobsText,
  stageButtonName,
  stageHint,
  withOverviewStage,
} from './overview-stage.ts';

describe('overviewStageOf', () => {
  it.each([
    ['stage=backlog', 'backlog'],
    ['stage=ready', 'ready'],
    ['stage=working', 'working'],
    ['stage=in-review', 'in-review'],
    ['stage=merged', 'merged'],
  ])('reads %s', (search, stage) => {
    expect(overviewStageOf(new URLSearchParams(search))).toBe(stage);
  });

  it.each([
    ['', 'no parameter'],
    ['stage=', 'an empty value'],
    ['stage=done', 'an unknown value'],
    ['stage=Merged', 'another case'],
    ['stage=in_review', 'another spelling'],
    ['stage=%20merged', 'a padded value'],
  ])('falls back to Ready for %s (%s)', (search) => {
    expect(overviewStageOf(new URLSearchParams(search))).toBe('ready');
  });

  it('takes the first of a repeated parameter', () => {
    expect(
      overviewStageOf(new URLSearchParams('stage=merged&stage=backlog')),
    ).toBe('merged');
    expect(
      overviewStageOf(new URLSearchParams('stage=nope&stage=backlog')),
    ).toBe('ready');
  });
});

describe('withOverviewStage', () => {
  it('sets the stage and keeps the other parameters', () => {
    const params = new URLSearchParams(
      'period=30d&project=demo&kind=bug&milestone=v2',
    );
    expect(withOverviewStage(params, 'in-review').toString()).toBe(
      'period=30d&project=demo&kind=bug&milestone=v2&stage=in-review',
    );
  });

  it('leaves Ready out of the URL', () => {
    const params = new URLSearchParams('period=7d&stage=merged');
    expect(withOverviewStage(params, 'ready').toString()).toBe('period=7d');
  });

  it('replaces every repeated stage', () => {
    const params = new URLSearchParams('stage=merged&stage=backlog');
    expect(withOverviewStage(params, 'working').toString()).toBe(
      'stage=working',
    );
  });
});

describe('texts', () => {
  it('names the running jobs', () => {
    expect(runningJobsText(0)).toBe('No job running now');
    expect(runningJobsText(1)).toBe('1 job running now');
    expect(runningJobsText(3)).toBe('3 jobs running now');
  });

  it('gives each group its hint', () => {
    expect(stageHint('backlog', 2)).toBe('Not ready for the factory yet');
    expect(stageHint('ready', undefined)).toBe(
      'The factory can take these now',
    );
    expect(stageHint('in-review', 0)).toBe(
      'Waiting for the reviewer or a new round',
    );
    expect(stageHint('merged', 0)).toBe('Merged in this period');
    expect(stageHint('working', 2)).toBe('2 jobs running now');
    expect(stageHint('working', undefined)).toBeUndefined();
  });

  it('names the link to every issue of a group', () => {
    expect(allIssuesText('backlog', 7)).toBe('All 7 backlog issues');
    expect(allIssuesText('ready', 6)).toBe('All 6 ready issues');
    expect(allIssuesText('working', 9)).toBe('All 9 issues in work');
    expect(allIssuesText('in-review', 8)).toBe('All 8 issues in review');
    expect(allIssuesText('merged', 1200)).toBe('All 1,200 merged issues');
  });

  it('says when a group is empty', () => {
    expect(noIssueInText('in-review')).toBe(
      'No issue in In review in this period.',
    );
  });

  it('names a stage button', () => {
    expect(stageButtonName('ready', 6)).toBe('Ready, 6 issues');
    expect(stageButtonName('merged', 1)).toBe('Merged, 1 issue');
    expect(stageButtonName('backlog', 0)).toBe('Backlog, 0 issues');
  });
});
