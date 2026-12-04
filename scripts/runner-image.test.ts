import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { parse } from 'yaml';
import { describe, expect, it } from 'vitest';

const root = path.resolve(import.meta.dirname, '..');

async function text(file: string): Promise<string> {
  return readFile(path.join(root, file), 'utf8');
}

function buildArgument(dockerfile: string, name: string): string | undefined {
  const match = new RegExp(`^ARG ${name}=(\\S+)$`, 'm').exec(dockerfile);
  return match?.[1];
}

describe('Dockerfile.runner', () => {
  it.each(['GH_VERSION', 'GLAB_VERSION'])(
    'pins the same %s as the instance image',
    async (name) => {
      const instance = buildArgument(await text('Dockerfile'), name);
      const runner = buildArgument(await text('Dockerfile.runner'), name);
      expect(instance).toBeDefined();
      expect(runner).toBe(instance);
    },
  );

  it.each([
    'DOCKER_VERSION',
    'COMPOSE_VERSION',
    'CLAUDE_CODE_VERSION',
    'CODEX_VERSION',
  ])('pins %s with a build argument', async (name) => {
    expect(buildArgument(await text('Dockerfile.runner'), name)).toMatch(
      /^\d+\.\d+\.\d+$/,
    );
  });

  it('labels the pinned agent versions', async () => {
    const dockerfile = await text('Dockerfile.runner');
    expect(dockerfile).toContain(
      'org.factorydeck.runner.claude-code.version="${CLAUDE_CODE_VERSION}"',
    );
    expect(dockerfile).toContain(
      'org.factorydeck.runner.codex.version="${CODEX_VERSION}"',
    );
  });

  it('starts as root under tini with its entry point, the home and the Docker data as volumes, and no healthcheck', async () => {
    const dockerfile = await text('Dockerfile.runner');
    expect(dockerfile).toContain(
      'ENTRYPOINT ["tini", "--", "factorydeck-runner-entrypoint"]',
    );
    expect(dockerfile).toContain(
      'COPY scripts/runner-entrypoint.sh /usr/local/bin/factorydeck-runner-entrypoint',
    );
    expect(dockerfile).not.toMatch(/^USER /m);
    expect(dockerfile).toMatch(/^VOLUME \/home\/runner$/m);
    expect(dockerfile).toMatch(/^VOLUME \/var\/lib\/docker$/m);
    expect(dockerfile).toMatch(/DISABLE_AUTOUPDATER=1/);
    expect(dockerfile).not.toMatch(/^HEALTHCHECK/m);
  });

  it('makes runner, uid 1000, a member of the docker group', async () => {
    const dockerfile = await text('Dockerfile.runner');
    expect(dockerfile).toContain(
      'usermod --login runner --home /home/runner node',
    );
    expect(dockerfile).toContain('groupadd --system docker');
    expect(dockerfile).toContain('usermod --append --groups docker runner');
    expect(await text('scripts/runner-entrypoint.sh')).toMatch(
      /^runner_uid=1000$/m,
    );
  });

  it('installs the Docker daemon from the same pinned archive as the CLI', async () => {
    const dockerfile = await text('Dockerfile.runner');
    expect(dockerfile).toContain(
      'curl -fsSL --retry 3 -o docker.tgz "https://download.docker.com/linux/static/stable/${arch}/docker-${DOCKER_VERSION}.tgz"',
    );
    const binaries = /for binary in ([^;]+); do/.exec(dockerfile)?.[1];
    expect(binaries?.split(' ')).toEqual(
      expect.arrayContaining([
        'docker',
        'dockerd',
        'docker-proxy',
        'containerd',
        'containerd-shim-runc-v2',
        'runc',
      ]),
    );
    expect(dockerfile).toMatch(/apt-get install[^&]+ iptables /);
  });
});

interface RunnerCompose {
  services: {
    runner: {
      image: string;
      hostname: string;
      command: string[];
      restart: string;
      stop_grace_period: string;
      volumes: string[];
      environment?: unknown;
    };
  };
  volumes: Record<string, unknown>;
}

describe('deploy/runner/compose.yml', () => {
  it('runs one runner named after FACTORYDECK_RUNNER_NAME on a named volume', async () => {
    const compose = parse(
      await text('deploy/runner/compose.yml'),
    ) as RunnerCompose;
    const runner = compose.services.runner;
    expect(runner).toEqual({
      image:
        'ghcr.io/cgseb/factorydeck-runner:${FACTORYDECK_RUNNER_VERSION:-latest}',
      hostname: '${FACTORYDECK_RUNNER_NAME:-factorydeck-runner}',
      command: [
        '${FACTORYDECK_URL:?Set FACTORYDECK_URL in the .env next to compose.yml}',
      ],
      restart: 'unless-stopped',
      stop_grace_period: '30s',
      volumes: ['runner-home:/home/runner'],
    });
    expect(Object.keys(compose.volumes)).toEqual(['runner-home']);
  });

  it('fixes no project name, so each folder is its own project with its own volume', async () => {
    const compose = parse(await text('deploy/runner/compose.yml')) as Record<
      string,
      unknown
    >;
    expect(compose).not.toHaveProperty('name');
  });

  it('has an .env.example with the three variables the compose file reads', async () => {
    const names = (await text('deploy/runner/.env.example'))
      .split('\n')
      .filter((line) => /^[A-Z_]+=/.test(line))
      .map((line) => line.split('=')[0]);
    expect(names).toEqual([
      'FACTORYDECK_URL',
      'FACTORYDECK_RUNNER_NAME',
      'FACTORYDECK_RUNNER_VERSION',
    ]);
  });
});
