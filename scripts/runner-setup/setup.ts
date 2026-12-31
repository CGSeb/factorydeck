import {
  type Agent,
  CODEX,
  enableCodexSubagents,
  usableAgents,
} from './agents.ts';
import { updateAgentClis } from './agent-clis.ts';
import { type SetupContext, errorOf } from './context.ts';
import { gitHosts, setUpGitHosts, setUpIdentity } from './git-host.ts';
import { pluginId, readManifest, skillsFor, skillsSource } from './skills.ts';
import { readState, writeState } from './state.ts';
import { readStart } from './variables.ts';

export const SECRET_VARIABLES = [
  'FACTORYDECK_RUNNER_TOKEN',
  'GH_TOKEN',
  'GITLAB_TOKEN',
  'CLAUDE_CODE_OAUTH_TOKEN',
  'ANTHROPIC_API_KEY',
  'OPENAI_API_KEY',
  'LINEAR_API_KEY',
  'JIRA_API_TOKEN',
] as const;
const MIN_SECRET_VALUE = 8;
const SECRET = '[secret]';

export type SetupResult = { code: number } | { code: 0; plan: string[] };

function maskedContext(context: SetupContext): SetupContext {
  const values = SECRET_VARIABLES.map((name) =>
    (context.env[name] ?? '').trim(),
  )
    .filter((found) => found.length >= MIN_SECRET_VALUE)
    .sort((a, b) => b.length - a.length);
  const mask = (line: string): string =>
    values.reduce((text, secret) => text.replaceAll(secret, SECRET), line);
  return {
    ...context,
    out: (line) => context.out(mask(line)),
    err: (line) => context.err(mask(line)),
  };
}

function versionsLine(skills: Map<Agent, string>): string {
  const versions = new Set(skills.values());
  if (versions.size === 0) return 'none';
  if (versions.size === 1) return [...versions][0] ?? 'none';
  return [...skills]
    .map(([agent, version]) => `${agent.name} ${version}`)
    .join(', ');
}

export function summaryLine(
  name: string,
  skills: Map<Agent, string>,
  hosts: string[],
): string {
  const agents = [...skills.keys()].map((agent) => agent.name);
  const agentList = agents.length === 0 ? 'none' : agents.join(', ');
  const hostList = hosts.length === 0 ? 'none' : hosts.join(', ');
  return `Runner ${name}: ${agentList} · git host ${hostList} · skills ${versionsLine(skills)}`;
}

async function installHooks(context: SetupContext): Promise<void> {
  const result = await context.run('factorydeck', ['hooks', 'install']);
  if ('stdout' in result) {
    for (const line of result.stdout.split('\n')) {
      if (line.trim() !== '') context.out(line);
    }
  }
  const error = errorOf(result);
  if (error !== undefined) context.out(`Could not install the hooks: ${error}`);
}

async function skillsOf(
  context: SetupContext,
  agents: Agent[],
  state: { skillsPlugin: string | undefined },
): Promise<Map<Agent, string>> {
  const skills = new Map<Agent, string>();
  if (agents.length === 0) return skills;
  const source = skillsSource(context);
  const manifest = await readManifest(context, source);
  if (!('error' in manifest)) state.skillsPlugin = pluginId(manifest);
  for (const agent of agents) {
    const result = await skillsFor(context, agent, {
      source,
      manifest,
      knownId: state.skillsPlugin,
    });
    if ('version' in result) skills.set(agent, result.version);
  }
  return skills;
}

function optionGiven(args: string[], option: string): boolean {
  return args.some((arg) => arg === option || arg.startsWith(`${option}=`));
}

function agentArgs(args: string[], agents: Agent[]): string[] {
  if (optionGiven(args, '--agent')) return [];
  if (agents.length === 0) return ['--agent', 'none'];
  return agents.flatMap((agent) => ['--agent', agent.id]);
}

export async function setup(
  args: string[],
  given: SetupContext,
): Promise<SetupResult> {
  const context = maskedContext(given);
  const start = await readStart(args, context.env, context);
  if ('lines' in start) {
    for (const line of start.lines) context.err(line);
    return { code: 2 };
  }
  const working = await updateAgentClis(context);
  const state = await readState(context.home);
  const hosts = gitHosts(context);
  await setUpGitHosts(context, state, hosts);
  await setUpIdentity(context, state, hosts);
  const agents = await usableAgents(context, state, working);
  if (agents.includes(CODEX)) await enableCodexSubagents(context);
  const skills = await skillsOf(context, agents, state);
  await installHooks(context);
  await writeState(context.home, state);
  const offered = agents.filter((agent) => skills.has(agent));
  context.out(
    summaryLine(
      start.name,
      skills,
      hosts.map((host) => host.host),
    ),
  );
  return {
    code: 0,
    plan: [start.name, ...start.args, ...agentArgs(start.args, offered)],
  };
}
