import { describe, expect, it } from 'vitest';
import { DEFAULT_CONFIG, DEFAULT_RULES, roleOf, rulesFor } from './config.ts';

describe('default role rules', () => {
  it('apply in their order', () => {
    const config = DEFAULT_CONFIG;
    expect(
      config.rules.roles.map(({ name, description }) => [
        name,
        description?.source,
      ]),
    ).toEqual([
      ['builder', '^(Build|Worker for) '],
      ['reviewer', '^Review '],
      ['shipper', '^(Ship|Merge|Push) '],
      ['reworker', '^(Rework|Rebase|Update) '],
      ['spec-checker', 'check-spec'],
      ['debugger', '^Debug '],
      ['bug-checker', 'check-bug'],
    ]);
    expect(
      config.rules.roles.every((rule) => rule.agentType === undefined),
    ).toBe(true);
    expect(
      config.rules.roles.every((rule) => rule.description?.flags === 'i'),
    ).toBe(true);
  });

  it('give each default role to the descriptions build-feature and fix-bug write', () => {
    const role = (description: string): string =>
      roleOf(DEFAULT_RULES, { agentType: 'general-purpose', description });
    expect(role('Worker for #23')).toBe('builder');
    expect(role('Review #23')).toBe('reviewer');
    expect(role('Ship #23')).toBe('shipper');
    expect(role('Rebase #23')).toBe('reworker');
    expect(role('Run check-spec on 006')).toBe('spec-checker');
    expect(role('Debug #23')).toBe('debugger');
    expect(role('check-bug #23')).toBe('bug-checker');
  });

  it('apply to a session of no project', () => {
    expect(rulesFor(DEFAULT_CONFIG, '/p')).toEqual(DEFAULT_RULES);
    expect(rulesFor(DEFAULT_CONFIG)).toEqual(DEFAULT_RULES);
  });
});
