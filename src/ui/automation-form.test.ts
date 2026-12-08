import { describe, expect, it } from 'vitest';
import {
  automationChanged,
  jobsValue,
  keptAutomationEdits,
  labelPieces,
  normalLabels,
  settingsOf,
  shownEdits,
  valuesOf,
} from './automation-form.ts';
import {
  jobsHint,
  milestoneOptions,
  showsNoRunner,
} from './automation-options.ts';
import { automationOff, someMilestones } from './automation-fixtures.ts';

const saved = {
  ...automationOff,
  autoBuild: true,
  milestone: '2.1',
  maxRunning: 4,
  runnerLabels: ['gpu', 'linux'],
  priorityLabels: ['P0', 'needs fix'],
};

describe('valuesOf', () => {
  it('shows the saved labels joined by a comma and an empty field for the defaults', () => {
    expect(valuesOf(saved)).toEqual({
      autoBuild: true,
      autoFix: false,
      milestone: '2.1',
      maxRunning: '4',
      runnerLabels: 'gpu, linux',
      priorityLabels: 'P0, needs fix',
      model: '',
      modelName: '',
      effort: '',
    });
    expect(valuesOf(automationOff)).toMatchObject({
      milestone: '',
      maxRunning: '',
      runnerLabels: '',
      priorityLabels: '',
    });
  });
});

describe('labels', () => {
  it('splits on commas and whitespace and drops empty pieces, as typed', () => {
    expect(labelPieces(' GPU,, linux\tx ,')).toEqual(['GPU', 'linux', 'x']);
    expect(labelPieces('  ')).toEqual([]);
  });

  it('normalises lower-cased, kept once and sorted for the comparison', () => {
    expect(normalLabels('Linux, gpu GPU')).toEqual(['gpu', 'linux']);
  });
});

describe('jobsValue', () => {
  it('reads empty as the default and digits as a number', () => {
    expect(jobsValue('  ')).toBeNull();
    expect(jobsValue(' 03 ')).toBe(3);
    expect(jobsValue('1.5')).toBeUndefined();
    expect(jobsValue('-1')).toBeUndefined();
    expect(jobsValue('two')).toBeUndefined();
  });
});

describe('automationChanged', () => {
  it('sees no change for a reordered or re-cased label list or the same number', () => {
    expect(
      automationChanged(saved, {
        ...valuesOf(saved),
        runnerLabels: 'LINUX gpu,',
        maxRunning: '04',
      }),
    ).toBe(false);
  });

  it('sees a change in each setting, and in a number that does not parse', () => {
    const values = valuesOf(saved);
    expect(automationChanged(saved, { ...values, autoFix: true })).toBe(true);
    expect(automationChanged(saved, { ...values, milestone: '' })).toBe(true);
    expect(automationChanged(saved, { ...values, maxRunning: '' })).toBe(true);
    expect(automationChanged(saved, { ...values, maxRunning: 'x' })).toBe(true);
    expect(automationChanged(saved, { ...values, runnerLabels: 'gpu' })).toBe(
      true,
    );
  });
});

describe('settingsOf', () => {
  it('sends empty as null, a whole number as that number, and the labels as typed', () => {
    expect(
      settingsOf({
        autoBuild: true,
        autoFix: false,
        milestone: '',
        maxRunning: '',
        runnerLabels: 'GPU, linux',
        priorityLabels: ' P0 ,, p0, needs fix,',
        model: 'opus',
        modelName: '',
        effort: 'high',
      }),
    ).toEqual({
      status: 'ok',
      settings: {
        autoBuild: true,
        autoFix: false,
        milestone: null,
        maxRunning: null,
        runnerLabels: ['GPU', 'linux'],
        priorityLabels: ['P0', 'needs fix'],
        model: 'opus',
        effort: 'high',
      },
    });
    expect(settingsOf({ ...valuesOf(saved), maxRunning: '32' })).toMatchObject({
      settings: {
        maxRunning: 32,
        milestone: '2.1',
      },
    });
  });

  it('refuses anything else than a whole number from 1 to 32', () => {
    for (const text of ['0', '33', '1.5', 'x', '-2']) {
      expect(settingsOf({ ...valuesOf(saved), maxRunning: text })).toEqual({
        status: 'refused',
        field: 'maxRunning',
        message: 'Jobs at once must be a whole number from 1 to 32',
      });
    }
  });
});

describe('milestoneOptions', () => {
  it('lists Any milestone, then the milestones with closed ones marked', () => {
    expect(milestoneOptions(null, someMilestones)).toEqual([
      { value: '', label: 'Any milestone' },
      { value: '2.1', label: '2.1' },
      { value: '2.2', label: '2.2' },
      { value: '2.0', label: '2.0 · closed' },
    ]);
  });

  it('shows a stored title that is not among them right after Any milestone', () => {
    expect(milestoneOptions('Gone', someMilestones).slice(0, 2)).toEqual([
      { value: '', label: 'Any milestone' },
      { value: 'Gone', label: 'Gone (not found)' },
    ]);
  });
});

describe('hints and warning', () => {
  it('names the default of Jobs at once', () => {
    expect(jobsHint(5)).toBe('Default: 5, from build.parallel_workers');
    expect(jobsHint(null)).toBe('Default: 3');
  });

  it('warns only when a saved switch is on and no runner can take the jobs', () => {
    const waiting = {
      agent: 'claude-code',
      labels: [],
      project: false,
      tracker: null,
    };
    expect(showsNoRunner({ ...automationOff, waitingFor: waiting })).toBe(
      false,
    );
    expect(
      showsNoRunner({ ...automationOff, autoFix: true, waitingFor: waiting }),
    ).toBe(true);
    expect(showsNoRunner({ ...automationOff, autoBuild: true })).toBe(false);
  });
});

describe('keptAutomationEdits', () => {
  it('keeps only the edits made while the save ran', () => {
    const sent = valuesOf(saved);
    expect(
      keptAutomationEdits(
        { autoFix: false, runnerLabels: 'gpu, linux, x', milestone: '2.1' },
        sent,
      ),
    ).toEqual({ runnerLabels: 'gpu, linux, x' });
  });
});

describe('shownEdits', () => {
  it('keeps edits while the saved automation stays the same', () => {
    expect(
      shownEdits({ base: saved, fields: { autoFix: false } }, saved),
    ).toEqual({ autoFix: false });
  });

  it('drops edits that were no change once the saved automation changes', () => {
    const next = { ...saved, maxRunning: 7 };
    expect(
      shownEdits(
        { base: saved, fields: { autoFix: false, runnerLabels: 'LINUX gpu' } },
        next,
      ),
    ).toEqual({});
  });

  it('keeps real unsaved changes when the saved automation changes', () => {
    const next = { ...saved, maxRunning: 7 };
    expect(
      shownEdits({ base: saved, fields: { autoFix: true } }, next),
    ).toEqual({
      autoFix: true,
    });
  });
});

describe('shownEdits with several fields', () => {
  it('drops an undone field and keeps a real change once the saved automation changes', () => {
    const next = { ...saved, autoFix: true };
    expect(
      shownEdits(
        {
          base: saved,
          fields: {
            autoFix: false,
            maxRunning: '6',
            runnerLabels: 'LINUX gpu',
          },
        },
        next,
      ),
    ).toEqual({ maxRunning: '6' });
  });
});

describe('shownEdits with the model fields', () => {
  it('keeps the model with an edited model name once the saved model becomes an alias', () => {
    const base = { ...saved, model: 'claude-x' };
    const next = { ...saved, model: 'opus' };
    const fields = shownEdits(
      { base, fields: { modelName: 'claude-y' } },
      next,
    );
    expect(fields).toEqual({ model: ':other', modelName: 'claude-y' });
    expect(automationChanged(next, { ...valuesOf(next), ...fields })).toBe(
      true,
    );
  });
});

describe('keptAutomationEdits with the model fields', () => {
  it('keeps the model with a model name edited while the save ran', () => {
    const sent = { ...valuesOf(saved), model: ':other', modelName: 'OPUS' };
    expect(
      keptAutomationEdits({ model: ':other', modelName: 'OPUSX' }, sent),
    ).toEqual({ model: ':other', modelName: 'OPUSX' });
  });
});

describe('milestoneOptions with an edited title', () => {
  it('keeps an option for an edited title no longer in the list', () => {
    expect(milestoneOptions('2.1', [], '2.0').map((o) => o.label)).toEqual([
      'Any milestone',
      '2.1 (not found)',
      '2.0 (not found)',
    ]);
    expect(milestoneOptions(null, someMilestones, '2.1')).toHaveLength(4);
  });
});

describe('priority labels', () => {
  it('sees no change for the same list with other spaces, empty pieces or a later duplicate', () => {
    expect(
      automationChanged(saved, {
        ...valuesOf(saved),
        priorityLabels: ' P0,needs fix ,, p0 ',
      }),
    ).toBe(false);
  });

  it('sees a change in the order or the letter case', () => {
    const values = valuesOf(saved);
    expect(
      automationChanged(saved, { ...values, priorityLabels: 'needs fix, P0' }),
    ).toBe(true);
    expect(
      automationChanged(saved, { ...values, priorityLabels: 'p0, needs fix' }),
    ).toBe(true);
    expect(automationChanged(saved, { ...values, priorityLabels: '' })).toBe(
      true,
    );
  });
});
