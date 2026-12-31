import { readdir, readlink } from 'node:fs/promises';
import path from 'node:path';
import {
  agentClisBin,
  agentClisRoot,
} from './runner-setup/agent-cli-copies.ts';
import { setup } from './runner-setup/setup.ts';
import { type SetupTest, setupTest } from './runner-setup-fixture.ts';

export const CLAUDE_PRIVATE =
  '~/.local/share/factorydeck/agent-clis/claude-code';
export const CODEX_PRIVATE = '~/.local/share/factorydeck/agent-clis/codex';

export interface ClisTest {
  t: SetupTest;
  plan: (args?: string[]) => Promise<string[]>;
  selected: (program: 'claude' | 'codex') => Promise<string>;
  privateVersions: (id: string) => Promise<string[]>;
  privateCli: (id: string, version: string, program: string) => string;
  logIn: () => void;
}

export function clisTest(): ClisTest {
  const t = setupTest();
  return {
    t,
    plan: async (args: string[] = []): Promise<string[]> => {
      const result = await setup(args, t.context());
      if (!('plan' in result)) throw new Error(`exit ${String(result.code)}`);
      return result.plan.slice(1);
    },
    selected: async (program: 'claude' | 'codex'): Promise<string> => {
      const target = await readlink(path.join(agentClisBin(t.home), program));
      return target.replaceAll(t.home, '~').replaceAll(t.root, '<root>');
    },
    privateVersions: async (id: string): Promise<string[]> => {
      try {
        return (await readdir(path.join(agentClisRoot(t.home), id))).sort();
      } catch {
        return [];
      }
    },
    privateCli: (id: string, version: string, program: string): string => {
      return path.join(agentClisRoot(t.home), id, version, 'bin', program);
    },
    logIn: (): void => {
      t.env['ANTHROPIC_API_KEY'] = 'sk-ant-api-example-key';
      t.env['OPENAI_API_KEY'] = 'sk-openai-example-key';
    },
  };
}
