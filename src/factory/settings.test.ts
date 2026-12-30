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

  it('reads a list with its YAML aliases resolved', () => {
    const settings = parseFactorySettings(
      'c: &c codex\nu: &u [claude-code, codex]\nm: &m {a: 1}\nagents:\n  used: [claude-code, *c]\n  aliased: *u\n  mapping: *m\n',
    );
    expect(settings.list('agents.used')).toEqual(['claude-code', 'codex']);
    expect(settings.list('agents.aliased')).toEqual(['claude-code', 'codex']);
    expect(settings.list('agents.mapping')).toBeUndefined();
  });

  it('reads a raw value with its YAML aliases resolved', () => {
    const settings = parseFactorySettings(
      'shared: &roles\n  worker: codex\none: &agent claude-code\nagents:\n  by_role: *roles\n  nested:\n    reviewer: *agent\n',
    );
    expect(settings.value('agents.by_role')).toEqual({ worker: 'codex' });
    expect(settings.value('agents.nested')).toEqual({
      reviewer: 'claude-code',
    });
    expect(settings.value('agents.missing')).toBeUndefined();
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

  it('reports a raw value whose aliases expand too far as invalid YAML', () => {
    const lines = ['a0: &a0 [x, x, x, x, x, x, x, x, x, x]'];
    for (let level = 1; level < 8; level += 1) {
      lines.push(
        `a${level}: &a${level} [${Array.from({ length: 10 }, () => `*a${level - 1}`).join(', ')}]`,
      );
    }
    lines.push('agents:', '  by_role: *a7');
    const settings = parseFactorySettings(lines.join('\n'));
    expect(() => settings.value('agents.by_role')).toThrow(
      new FactorySettingsError('docs/agents/factory.yml is not valid YAML'),
    );
  });
});
