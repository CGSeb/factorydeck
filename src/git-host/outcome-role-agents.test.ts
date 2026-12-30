import { describe, expect, it } from 'vitest';
import {
  FactorySettingsError,
  parseFactorySettings,
} from '../factory/settings.ts';
import { isClaimedRoleAgents } from '../runners/role-agents.ts';
import { outcomeSettingsOf } from './outcome-settings.ts';

const LABELS = `issues:
  labels:
    ready: agent:ready
    working: agent:working
    needs_spec: agent:needs-spec
    review: agent:review
    blocked: agent:blocked
`;

function agentsWith(agents: string) {
  const settings = outcomeSettingsOf(
    parseFactorySettings(`${LABELS}agents:\n${agents}`),
  );
  return { agent: settings.agent, roleAgents: settings.roleAgents };
}

function refusal(agents: string): string {
  try {
    agentsWith(agents);
  } catch (error) {
    if (error instanceof FactorySettingsError) return error.message;
    throw error;
  }
  return 'accepted';
}

describe('agents.by_role', () => {
  it('requires the orchestrator then each explicit agent once, for the example of the skills contract', () => {
    expect(
      agentsWith(
        [
          '  used: [claude-code, codex]',
          '  by_role:',
          '    worker: codex',
          '    reviewer: claude-code',
          '    shipper: claude-code',
          '',
        ].join('\n'),
      ),
    ).toEqual({ agent: 'claude-code', roleAgents: ['claude-code', 'codex'] });
  });

  it('requires nothing without a mapping or with an empty one, keeping the legacy orchestrator', () => {
    expect(agentsWith("  used: [' Codex ', gemini-cli]\n")).toEqual({
      agent: 'codex',
      roleAgents: [],
    });
    expect(agentsWith('  used: [gemini-cli]\n  by_role: {}\n')).toEqual({
      agent: 'gemini-cli',
      roleAgents: [],
    });
    expect(agentsWith('  by_role: {}\n')).toEqual({
      agent: 'claude-code',
      roleAgents: [],
    });
  });

  it('resolves YAML aliases in the mapping and its values', () => {
    expect(
      agentsWith(
        [
          '  shared: &roles',
          '    worker: codex',
          '  used: [claude-code, codex]',
          '  by_role: *roles',
          '',
        ].join('\n'),
      ),
    ).toEqual({ agent: 'claude-code', roleAgents: ['claude-code', 'codex'] });
    expect(
      agentsWith(
        [
          '  second: &second codex',
          '  used: [claude-code, codex]',
          '  by_role:',
          '    worker: *second',
          '',
        ].join('\n'),
      ),
    ).toEqual({ agent: 'claude-code', roleAgents: ['claude-code', 'codex'] });
  });

  it('resolves YAML aliases in agents.used', () => {
    expect(
      agentsWith(
        [
          '  second: &second codex',
          '  used: [claude-code, *second]',
          '  by_role:',
          '    worker: codex',
          '',
        ].join('\n'),
      ),
    ).toEqual({ agent: 'claude-code', roleAgents: ['claude-code', 'codex'] });
    expect(
      agentsWith(
        [
          '  shared: &used [codex, claude-code]',
          '  used: *used',
          '  by_role:',
          '    worker: claude-code',
          '',
        ].join('\n'),
      ),
    ).toEqual({ agent: 'codex', roleAgents: ['codex', 'claude-code'] });
  });

  it('keeps the orchestrator first for a partial override, in worker, reviewer, shipper order', () => {
    expect(
      agentsWith(
        '  used: [codex, claude-code]\n  by_role:\n    shipper: claude-code\n',
      ),
    ).toEqual({ agent: 'codex', roleAgents: ['codex', 'claude-code'] });
    expect(
      agentsWith(
        '  used: [claude-code, codex]\n  by_role: { reviewer: codex, worker: claude-code }\n',
      ),
    ).toEqual({ agent: 'claude-code', roleAgents: ['claude-code', 'codex'] });
  });

  it('requires only the orchestrator when every explicit role names it, whatever else agents.used lists', () => {
    expect(
      agentsWith(
        '  used: [codex, claude-code]\n  by_role:\n    worker: codex\n',
      ),
    ).toEqual({ agent: 'codex', roleAgents: ['codex'] });
    expect(
      agentsWith(
        '  used: [claude-code, codex]\n  by_role:\n    worker: claude-code\n    reviewer: claude-code\n',
      ),
    ).toEqual({ agent: 'claude-code', roleAgents: ['claude-code'] });
  });

  it('lists an agent named by several roles once', () => {
    expect(
      agentsWith(
        '  used: [claude-code, codex]\n  by_role:\n    worker: codex\n    reviewer: codex\n    shipper: codex\n',
      ).roleAgents,
    ).toEqual(['claude-code', 'codex']);
  });

  it.each([
    [
      'null',
      '  by_role:\n',
      'it must be a mapping of worker, reviewer and shipper',
    ],
    [
      'a list',
      '  by_role: [codex]\n',
      'it must be a mapping of worker, reviewer and shipper',
    ],
    [
      'a text',
      '  by_role: codex\n',
      'it must be a mapping of worker, reviewer and shipper',
    ],
    [
      'an unknown role',
      '  by_role:\n    builder: codex\n',
      'unknown key "builder"',
    ],
    [
      'an unknown role before a bad value',
      '  by_role:\n    worker: gemini-cli\n    debugger: codex\n',
      'unknown key "debugger"',
    ],
    [
      'a null agent',
      '  by_role:\n    worker:\n',
      'worker must be claude-code or codex',
    ],
    [
      'a padded agent',
      "  by_role:\n    worker: ' codex'\n",
      'worker must be claude-code or codex',
    ],
    [
      'another case',
      '  by_role:\n    worker: Codex\n',
      'worker must be claude-code or codex',
    ],
    [
      'a list of agents',
      '  by_role:\n    worker: [codex]\n',
      'worker must be claude-code or codex',
    ],
    [
      'another agent',
      '  by_role:\n    reviewer: gemini-cli\n',
      'reviewer must be claude-code or codex',
    ],
    [
      'an agent missing from agents.used',
      '  by_role:\n    worker: claude-code\n    shipper: codex\n',
      'shipper codex is not in agents.used',
    ],
  ])('refuses %s', (_, byRole, reason) => {
    expect(refusal(`  used: [claude-code]\n${byRole}`)).toBe(
      `Invalid agents.by_role: ${reason}`,
    );
  });

  it('checks the first agent of agents.used as written, only for a nonempty mapping', () => {
    const first = 'the first agent of agents.used must be claude-code or codex';
    expect(
      refusal(
        "  used: [' Claude-Code ', codex]\n  by_role:\n    worker: codex\n",
      ),
    ).toBe(`Invalid agents.by_role: ${first}`);
    expect(
      refusal('  used: [gemini-cli, codex]\n  by_role:\n    worker: codex\n'),
    ).toBe(`Invalid agents.by_role: ${first}`);
    expect(refusal('  by_role:\n    worker: codex\n')).toBe(
      'Invalid agents.by_role: worker codex is not in agents.used',
    );
    expect(refusal("  used: [' Claude-Code ']\n  by_role: {}\n")).toBe(
      'accepted',
    );
  });

  it('cuts a long unknown key', () => {
    expect(refusal(`  by_role:\n    ${'x'.repeat(60)}: codex\n`)).toBe(
      `Invalid agents.by_role: unknown key "${'x'.repeat(38)}…`,
    );
  });

  it('refuses a repeated role as invalid YAML', () => {
    expect(
      refusal(
        '  used: [claude-code, codex]\n  by_role:\n    worker: codex\n    worker: codex\n',
      ),
    ).toBe('docs/agents/factory.yml is not valid YAML');
  });
});

describe('isClaimedRoleAgents', () => {
  it('accepts an empty list, or one or two unique supported agents starting with the job agent', () => {
    expect(isClaimedRoleAgents([], 'gemini-cli')).toBe(true);
    expect(isClaimedRoleAgents(['codex'], 'codex')).toBe(true);
    expect(isClaimedRoleAgents(['claude-code', 'codex'], 'claude-code')).toBe(
      true,
    );
  });

  it.each([
    ['null', null],
    ['a text', 'claude-code,codex'],
    ['another first agent', ['codex', 'claude-code']],
    ['a duplicate', ['claude-code', 'claude-code']],
    ['an unsupported agent', ['claude-code', 'gemini-cli']],
    ['three agents', ['claude-code', 'codex', 'codex']],
    ['a number', ['claude-code', 1]],
  ])('refuses %s', (_, value) => {
    expect(isClaimedRoleAgents(value, 'claude-code')).toBe(false);
  });
});
