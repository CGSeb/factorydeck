import { describe, expect, it } from 'vitest';
import {
  gitHostTracker,
  linearFactory,
  linearOptions,
  linearTracker,
} from './project-tracker-fixtures.ts';
import {
  connectionOptions,
  differs,
  effectiveTeam,
  fromFactory,
  keptLabel,
  labelOptions,
  projectName,
  projectOptions,
  startValues,
  teamOptions,
} from './tracker-form-view.ts';
import { someConnections } from './trackers-fixtures.ts';

const factory = {
  ...linearFactory,
  team: 'eng',
  project: 'Web app',
  label: 'agent',
};

const edited = linearTracker({
  team: 'ENG',
  project: { id: 'project-web', name: 'Web app' },
  label: 'agent',
});

describe('startValues', () => {
  it('starts from the stored settings with « Edit »', () => {
    expect(startValues(edited, someConnections)).toEqual({
      connection: 2,
      team: 'ENG',
      project: 'project-web',
      label: 'agent',
      token: '',
      removeKey: false,
    });
  });

  it('starts from the first connection and factory.team from the git host', () => {
    expect(startValues(gitHostTracker(factory), someConnections)).toEqual({
      connection: 2,
      team: 'ENG',
      project: '',
      label: '',
      token: '',
      removeKey: false,
    });
    expect(
      startValues(gitHostTracker(linearFactory), someConnections).team,
    ).toBe('');
  });
});

describe('fromFactory', () => {
  it('takes the project and label factory.yml names when Linear has them', () => {
    expect(fromFactory(factory, linearOptions)).toEqual({
      project: 'project-web',
      label: 'agent',
    });
  });

  it('falls back to Any, comparing names exactly', () => {
    expect(
      fromFactory(
        { ...factory, project: 'web app', label: 'Agent' },
        linearOptions,
      ),
    ).toEqual({ project: '', label: '' });
    expect(fromFactory(null, linearOptions)).toEqual({
      project: '',
      label: '',
    });
  });
});

describe('select options', () => {
  const values = startValues(edited, someConnections);

  it('lists the connections in the list order', () => {
    expect(connectionOptions(someConnections, edited)).toEqual([
      { value: '2', label: 'acme · Linear' },
      { value: '1', label: 'Support desk · Linear' },
    ]);
  });

  it('starts the teams with the connection default', () => {
    expect(
      teamOptions({ ...values, team: '' }, someConnections, linearOptions),
    ).toEqual([
      { value: '', label: 'Connection default (ENG)' },
      { value: 'ENG', label: 'ENG · Engineering' },
      { value: 'OPS', label: 'OPS · Operations' },
    ]);
    expect(
      teamOptions(
        { ...values, connection: 1, team: '' },
        someConnections,
        linearOptions,
      )[0],
    ).toEqual({ value: '', label: 'Connection default (OPS)' });
  });

  it('shows a stored project or label Linear lacks right after Any', () => {
    const gone = linearTracker({
      project: { id: 'project-old', name: 'Old site' },
      label: 'legacy',
    });
    expect(projectOptions(gone, linearOptions).slice(0, 2)).toEqual([
      { value: '', label: 'Any' },
      { value: 'project-old', label: 'Old site (not found)' },
    ]);
    expect(
      labelOptions(
        gone,
        startValues(gone, someConnections),
        linearOptions,
      ).slice(0, 2),
    ).toEqual([
      { value: '', label: 'Any' },
      { value: 'legacy', label: 'legacy (not found)' },
    ]);
  });

  it('shows a factory.yml project Linear lacks, which cannot be picked', () => {
    const tracker = gitHostTracker({ ...factory, project: 'Mobile' });
    expect(projectOptions(tracker, linearOptions)[1]).toEqual({
      value: 'factory:Mobile',
      label: 'Mobile (not found)',
      disabled: true,
    });
    expect(
      labelOptions(
        gitHostTracker({ ...factory, label: 'bot' }),
        startValues(gitHostTracker(factory), someConnections),
        linearOptions,
      )[1],
    ).toEqual({ value: 'bot', label: 'bot (not found)' });
  });

  it('shows the stored values without a mark before the first options', () => {
    expect(projectOptions(edited, undefined)).toEqual([
      { value: '', label: 'Any' },
      { value: 'project-web', label: 'Web app' },
    ]);
    expect(labelOptions(edited, values, undefined)).toEqual([
      { value: '', label: 'Any' },
      { value: 'agent', label: 'agent' },
    ]);
  });
});

describe('form values', () => {
  const values = startValues(edited, someConnections);

  it('reads the effective team from the connection default', () => {
    expect(effectiveTeam({ ...values, team: '' }, someConnections)).toBe('ENG');
    expect(
      effectiveTeam({ ...values, connection: 1, team: '' }, someConnections),
    ).toBe('OPS');
    expect(effectiveTeam({ ...values, team: 'OPS' }, someConnections)).toBe(
      'OPS',
    );
  });

  it('names the chosen project from the options or the stored project', () => {
    expect(projectName(edited, values, linearOptions)).toBe('Web app');
    expect(projectName(edited, { ...values, project: '' }, linearOptions)).toBe(
      null,
    );
    expect(projectName(edited, values, undefined)).toBe('Web app');
  });

  it('keeps a label only when the new team has it', () => {
    expect(keptLabel('agent', linearOptions)).toBe('agent');
    expect(keptLabel('agent', { ...linearOptions, labels: [] })).toBe('');
  });

  it('counts a form as changed only when a value differs', () => {
    expect(differs(values, { ...values })).toBe(false);
    expect(differs({ ...values, token: 'k' }, values)).toBe(true);
    expect(differs({ ...values, removeKey: true }, values)).toBe(true);
    expect(differs({ ...values, label: '' }, values)).toBe(true);
  });
});
