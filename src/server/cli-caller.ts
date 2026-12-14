import type { CliSignedIn } from '../cli-login/connections.ts';
import type { TokenSignedIn } from '../runners/runner-tokens.ts';

export const RUN_LOGIN = 'Run factorydeck login';

export type CliCaller =
  | ({ kind: 'connection' } & CliSignedIn)
  | ({ kind: 'runner-token'; runnerName: string | undefined } & TokenSignedIn);

export function senderMachine(cli: CliCaller): string {
  return cli.kind === 'connection'
    ? cli.machine
    : (cli.runnerName ?? cli.tokenName);
}

export interface CliMe {
  account: CliCaller['account'];
  machine: string | null;
  runnerToken: { id: number; name: string } | null;
}

export function meOf(cli: CliCaller): CliMe {
  if (cli.kind === 'connection') {
    return { account: cli.account, machine: cli.machine, runnerToken: null };
  }
  return {
    account: cli.account,
    machine: cli.runnerName ?? null,
    runnerToken: { id: cli.tokenId, name: cli.tokenName },
  };
}
