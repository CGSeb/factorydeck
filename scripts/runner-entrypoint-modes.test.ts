import { describe, expect, it } from 'vitest';
import {
  asRunner,
  entrypoint,
  noDaemon,
  privileged,
  runnerOnly,
  unprivileged,
} from './runner-entrypoint-harness.ts';

describe('the runner entry point modes', () => {
  it.each([
    ['an unprivileged container', unprivileged, {}],
    ['an empty DOCKER_HOST', unprivileged, { DOCKER_HOST: '' }],
    [
      'another FACTORYDECK_DOCKER value',
      unprivileged,
      { FACTORYDECK_DOCKER: 'on' },
    ],
    ['FACTORYDECK_DOCKER=off', privileged, { FACTORYDECK_DOCKER: 'off' }],
    ['FACTORYDECK_DOCKER= Off ', privileged, { FACTORYDECK_DOCKER: ' Off ' }],
  ])(
    'starts no daemon in %s and says so once on stderr',
    async (_case, capEff, env) => {
      const run = await entrypoint(['https://deck.example.test'], {
        capEff,
        env,
      });
      expect(run.code).toBe(0);
      expect(run.stderr).toBe(noDaemon);
      expect(run.calls).toEqual([
        `${asRunner} https://deck.example.test`,
        'factorydeck runner start https://deck.example.test HOME=/home/runner',
      ]);
    },
  );

  it.each([
    [
      'DOCKER_HOST is set',
      ['https://deck.example.test'],
      { DOCKER_HOST: 'tcp://127.0.0.1:2375', FACTORYDECK_DOCKER: 'off' },
      asRunner,
    ],
    ['the first argument is --version', ['--version'], {}, runnerOnly],
    ['the first argument is --help', ['--help'], {}, runnerOnly],
  ])(
    'starts no daemon and prints nothing when %s',
    async (_case, args, env, command) => {
      const run = await entrypoint(args, { capEff: privileged, env });
      expect(run.code).toBe(0);
      expect(run.stderr).toBe('');
      expect(run.calls).toEqual([
        `${command} ${args.join(' ')}`,
        `factorydeck runner start ${args.join(' ')} HOME=/home/runner`,
      ]);
    },
  );
});
