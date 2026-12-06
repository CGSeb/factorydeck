export const COMMAND_NAMES = [
  'login',
  'logout',
  'status',
  'push',
  'hooks',
  'schedule',
  'runner',
] as const;

export type CommandName = (typeof COMMAND_NAMES)[number];

export function isCommand(name: string): name is CommandName {
  return COMMAND_NAMES.some((command) => command === name);
}

export const MAIN_HELP = [
  'Usage: factorydeck <command> [options]',
  '',
  'Commands:',
  '  login <url>     Log in to a FactoryDeck server by approving it in your browser',
  '  logout <url>    Log out of a FactoryDeck server and forget its token',
  '  status          Show the servers you are logged in to and check each token',
  "  push            Send what is new in your factory sessions to each project's dashboard",
  '  hooks install   Make Claude Code and Codex push after each turn',
  '  hooks uninstall Remove the hooks that hooks install added',
  '  schedule        Install or uninstall a push every 10 minutes',
  '  runner start    Start a runner that runs coding agents for a server',
  '',
  'Options:',
  '  --server <url>  Use this server instead, e.g. http://127.0.0.1:4317 in development',
  '  -h, --help      Show the help of a command',
  '  -v, --version   Show the version of the CLI and of its parser',
];

const SERVER_LINE =
  '  --server <url>  Use this server instead, e.g. http://127.0.0.1:4317 in development';

export const COMMAND_HELP: Record<CommandName, string[]> = {
  login: [
    'Usage: factorydeck login <url>',
    '',
    'Asks the FactoryDeck server at <url> for a login, shows its code and opens',
    'the page that approves it in your browser, waits until you approve it, then',
    'saves the token of this machine.',
    '',
    'Options:',
    SERVER_LINE,
  ],
  logout: [
    'Usage: factorydeck logout <url>',
    '',
    'Ends the connection of this machine to the FactoryDeck server at <url> and',
    'forgets its token.',
    '',
    'Options:',
    SERVER_LINE,
  ],
  status: [
    'Usage: factorydeck status',
    '',
    'Lists each server this machine is logged in to: its address, the account,',
    'the machine name, and ok or why the server refuses the token, then the',
    'installed hooks, the schedule, and the time and result of the last push.',
    '',
    'Options:',
    '  --server <url>  Show only this server',
  ],
  push: [
    'Usage: factorydeck push',
    '',
    'Reads the Claude Code and Codex session logs of this machine and sends what',
    'is new to the dashboard named by dashboard.url in the docs/agents/factory.yml',
    "of each project, or to a runner's instance for its clones. Only figures are",
    'sent, never the logs themselves.',
    '',
    'Options:',
    '  --server <url>  Send only the projects sent to this server',
    '  --hook          Push in the background and return at once, for agent hooks;',
    '                  the push writes its summary and errors to push.log',
  ],
  hooks: [
    'Usage: factorydeck hooks install',
    '       factorydeck hooks uninstall',
    '',
    'install adds a hook that runs factorydeck push --hook to the user settings',
    'of each coding agent found on this machine: on Stop and SessionEnd in the',
    'settings.json of Claude Code (CLAUDE_CONFIG_DIR, default ~/.claude), and as',
    'the notify program in the config.toml of Codex (CODEX_HOME, default ~/.codex).',
    'uninstall removes only what install added. Both print one line per agent.',
  ],
  schedule: [
    'Usage: factorydeck schedule install',
    '       factorydeck schedule uninstall',
    '',
    "install adds a task to the system's scheduler that runs",
    'factorydeck push --hook every 10 minutes: in your crontab on Linux, as a',
    'LaunchAgent of your user on macOS, in Task Scheduler on Windows.',
    'uninstall removes that task. No other task is touched.',
  ],
  runner: [
    'Usage: factorydeck runner start [<url>]',
    '',
    'Connects this machine to a FactoryDeck server as a runner that waits for jobs.',
    '',
    'A runner lets coding agents run every command without asking for permission.',
    'Run it only in a container or a virtual machine.',
    '',
    'Options:',
    '  --slots <n>     How many jobs it runs at once, from 1 to 16 (default 1)',
    '  --label <name>  A label of this runner; repeat it for several labels',
    '  --agent <name>  Offer only this agent: claude-code, codex or opencode;',
    '                  repeat it for several, or give none for no agent',
    '                  (default: every agent found)',
    SERVER_LINE,
    '',
    'With a runner token, used in place of a login for FACTORYDECK_URL:',
    '  FACTORYDECK_URL           The instance, used when no <url> is given',
    '  FACTORYDECK_RUNNER_TOKEN  A runner token of that instance',
    "  FACTORYDECK_RUNNER_NAME   This runner's name (default: the machine name)",
  ],
};
