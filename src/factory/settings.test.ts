import { describe, expect, it } from 'vitest';
import { FactorySettingsError, parseFactorySettings } from './settings.ts';

const SETTINGS = `version: 2
repository:
  git_host: ' github '
  empty: ''
  count: 3
build:
  auto_merge: false
agents:
  used: [Codex, claude-code]
  single: codex
`;

describe('parseFactorySettings', () => {
  it('reads trimmed texts and flags by dotted key', () => {
    const settings = parseFactorySettings(SETTINGS);
    expect(settings.text('repository.git_host')).toBe('github');
    expect(settings.requireText('repository.git_host')).toBe('github');
    expect(settings.flag('build.auto_merge')).toBe(false);
    expect(settings.requireFlag('build.auto_merge')).toBe(false);
  });

  it('reads a missing, empty or wrongly typed value as undefined', () => {
    const settings = parseFactorySettings(SETTINGS);
    expect(settings.text('repository.empty')).toBeUndefined();
    expect(settings.text('repository.count')).toBeUndefined();
    expect(settings.text('issues.labels.ready')).toBeUndefined();
    expect(settings.flag('repository.git_host')).toBeUndefined();
    expect(settings.list('agents.single')).toBeUndefined();
    expect(settings.list('agents.missing')).toBeUndefined();
  });

  it('reads a list by dotted key as plain values', () => {
    const settings = parseFactorySettings(SETTINGS);
    expect(settings.list('agents.used')).toEqual(['Codex', 'claude-code']);
  });

  it('names the key a required reader misses', () => {
    const settings = parseFactorySettings(SETTINGS);
    expect(() => settings.requireText('issues.labels.ready')).toThrow(
      'docs/agents/factory.yml has no issues.labels.ready',
    );
    expect(() => settings.requireFlag('repository.git_host')).toThrow(
      'docs/agents/factory.yml has no repository.git_host',
    );
  });

  it('reports invalid YAML', () => {
    expect(() => parseFactorySettings('repository: [unclosed')).toThrow(
      new FactorySettingsError('docs/agents/factory.yml is not valid YAML'),
    );
  });
});
