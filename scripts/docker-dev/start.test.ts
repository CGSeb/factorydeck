import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { INSTALL } from './app.ts';
import {
  type FileOwner,
  type Layout,
  type Ownership,
  addAccount,
  nodeOwnership,
  own,
  ownMountPoint,
  prepare,
  start,
} from './start.ts';

const OWNER = { uid: 1234, gid: 1235 };
let root: string;

beforeEach(() => {
  root = mkdtempSync(path.join(tmpdir(), 'docker-dev-'));
});

afterEach(() => {
  rmSync(root, { recursive: true, force: true });
});

function layout(passwd: string, group: string): Layout {
  const files = {
    app: path.join(root, 'app'),
    checkout: path.join(root, 'checkout'),
    home: path.join(root, 'home'),
    passwd: path.join(root, 'passwd'),
    group: path.join(root, 'group'),
  };
  writeFileSync(files.passwd, passwd);
  writeFileSync(files.group, group);
  return files;
}

const IMAGE_PASSWD =
  'root:x:0:0:root:/root:/bin/bash\nnode:x:1000:1000::/home/node:/bin/bash\n';
const IMAGE_GROUP = 'root:x:0:\nnode:x:1000:\n';

function recorder(owners: Record<string, Omit<FileOwner, 'directory'>> = {}): {
  ownership: Ownership;
  calls: string[];
} {
  const calls: string[] = [];
  const relative = (file: string): string => path.relative(root, file);
  return {
    calls,
    ownership: {
      stat: (file) => {
        const stats = nodeOwnership.stat(file);
        const owner = owners[relative(file)];
        return stats && owner ? { ...stats, ...owner } : stats;
      },
      chown: (file, uid, gid) => {
        calls.push(`chown ${relative(file)} ${String(uid)}:${String(gid)}`);
      },
      lchown: (file, uid, gid) => {
        calls.push(`lchown ${relative(file)} ${String(uid)}:${String(gid)}`);
      },
    },
  };
}

describe('the account of the checkout owner', () => {
  it('is added to passwd and group when the image has no such uid and gid', () => {
    const files = layout(IMAGE_PASSWD, IMAGE_GROUP);
    addAccount(OWNER, files);
    expect(readFileSync(files.passwd, 'utf8')).toBe(
      `${IMAGE_PASSWD}factorydeck:x:1234:1235::${files.home}:/bin/sh\n`,
    );
    expect(readFileSync(files.group, 'utf8')).toBe(
      `${IMAGE_GROUP}factorydeck:x:1235:\n`,
    );
  });

  it('is left alone when the image already has the uid and the gid', () => {
    const files = layout(IMAGE_PASSWD, IMAGE_GROUP);
    addAccount({ uid: 1000, gid: 1000 }, files);
    expect(readFileSync(files.passwd, 'utf8')).toBe(IMAGE_PASSWD);
    expect(readFileSync(files.group, 'utf8')).toBe(IMAGE_GROUP);
  });

  it('adds only the user when its group exists', () => {
    const files = layout(IMAGE_PASSWD, IMAGE_GROUP);
    addAccount({ uid: 1234, gid: 1000 }, files);
    expect(readFileSync(files.passwd, 'utf8')).toContain(
      'factorydeck:x:1234:1000:',
    );
    expect(readFileSync(files.group, 'utf8')).toBe(IMAGE_GROUP);
  });

  it('is added once across restarts of the same container', () => {
    const files = layout(IMAGE_PASSWD, IMAGE_GROUP);
    addAccount(OWNER, files);
    addAccount(OWNER, files);
    expect(readFileSync(files.passwd, 'utf8').match(/factorydeck/g)).toEqual([
      'factorydeck',
    ]);
    expect(readFileSync(files.group, 'utf8').match(/factorydeck/g)).toEqual([
      'factorydeck',
    ]);
  });

  it('goes on a line of its own when the file has no final newline', () => {
    const files = layout(IMAGE_PASSWD.trimEnd(), IMAGE_GROUP.trimEnd());
    addAccount(OWNER, files);
    expect(readFileSync(files.passwd, 'utf8').split('\n').at(-2)).toBe(
      `factorydeck:x:1234:1235::${files.home}:/bin/sh`,
    );
    expect(readFileSync(files.group, 'utf8').split('\n').at(-2)).toBe(
      'factorydeck:x:1235:',
    );
  });

  it('does not take a uid for a gid or a name for an id', () => {
    const files = layout(
      'root:x:0:0:root:/root:/bin/bash\n1234:x:7:1234::/:/bin/sh\n',
      'root:x:0:\n1235:x:7:1235\n',
    );
    addAccount(OWNER, files);
    expect(readFileSync(files.passwd, 'utf8')).toContain('factorydeck:x:1234:');
    expect(readFileSync(files.group, 'utf8')).toContain('factorydeck:x:1235:');
  });
});

describe('giving a folder to the checkout owner', () => {
  it('changes each entry below it, symbolic links themselves without following them, then the folder', () => {
    const folder = path.join(root, 'volume');
    mkdirSync(path.join(folder, '.pnpm', 'pkg'), { recursive: true });
    writeFileSync(path.join(folder, '.pnpm', 'pkg', 'index.js'), '');
    symlinkSync(path.join('.pnpm', 'pkg'), path.join(folder, 'pkg'));
    mkdirSync(path.join(root, 'elsewhere'));
    writeFileSync(path.join(root, 'elsewhere', 'source.ts'), '');
    symlinkSync(path.join('..', 'elsewhere'), path.join(folder, 'workspace'));
    const { ownership, calls } = recorder({ volume: { uid: 0, gid: 0 } });
    own(folder, OWNER, ownership);
    expect(calls.toSorted()).toEqual([
      'chown volume 1234:1235',
      'lchown volume/.pnpm 1234:1235',
      'lchown volume/.pnpm/pkg 1234:1235',
      'lchown volume/.pnpm/pkg/index.js 1234:1235',
      'lchown volume/pkg 1234:1235',
      'lchown volume/workspace 1234:1235',
    ]);
    expect(calls.at(-1)).toBe('chown volume 1234:1235');
  });

  it('changes nothing when the folder already belongs to the owner', () => {
    const folder = path.join(root, 'volume');
    mkdirSync(path.join(folder, 'pkg'), { recursive: true });
    const { ownership, calls } = recorder({ volume: OWNER });
    own(folder, OWNER, ownership);
    expect(calls).toEqual([]);
  });

  it('changes the folder when only its group differs', () => {
    const folder = path.join(root, 'volume');
    mkdirSync(folder);
    const { ownership, calls } = recorder({
      volume: { uid: OWNER.uid, gid: 0 },
    });
    own(folder, OWNER, ownership);
    expect(calls).toEqual(['chown volume 1234:1235']);
  });
});

describe('the node_modules mount point Docker creates in the checkout', () => {
  it('is given to the owner when root owns it and it is empty', () => {
    mkdirSync(path.join(root, 'node_modules'));
    const { ownership, calls } = recorder({
      node_modules: { uid: 0, gid: 0 },
    });
    ownMountPoint(path.join(root, 'node_modules'), OWNER, ownership);
    expect(calls).toEqual(['chown node_modules 1234:1235']);
  });

  it('is left alone when it holds files, a machine install root made', () => {
    mkdirSync(path.join(root, 'node_modules'));
    writeFileSync(path.join(root, 'node_modules', '.modules.yaml'), '');
    const { ownership, calls } = recorder({
      node_modules: { uid: 0, gid: 0 },
    });
    ownMountPoint(path.join(root, 'node_modules'), OWNER, ownership);
    expect(calls).toEqual([]);
  });

  it('is left alone when a user already owns it', () => {
    mkdirSync(path.join(root, 'node_modules'));
    const { ownership, calls } = recorder({ node_modules: OWNER });
    ownMountPoint(path.join(root, 'node_modules'), OWNER, ownership);
    expect(calls).toEqual([]);
  });

  it('is skipped when it is missing or is a file', () => {
    writeFileSync(path.join(root, 'node_modules'), '');
    const { ownership, calls } = recorder({
      node_modules: { uid: 0, gid: 0 },
    });
    ownMountPoint(path.join(root, 'node_modules'), OWNER, ownership);
    ownMountPoint(path.join(root, 'missing'), OWNER, ownership);
    expect(calls).toEqual([]);
  });
});

describe('preparing the container for the checkout owner', () => {
  it('adds the account and gives both dependency volumes, their mount points and the home', () => {
    const files = layout(IMAGE_PASSWD, IMAGE_GROUP);
    for (const folder of [
      'app/node_modules',
      'app/cli/node_modules',
      'checkout/node_modules',
      'checkout/cli/node_modules',
      'home',
    ]) {
      mkdirSync(path.join(root, folder), { recursive: true });
    }
    const rootOwned = { uid: 0, gid: 0 };
    const { ownership, calls } = recorder({
      'app/node_modules': rootOwned,
      'app/cli/node_modules': rootOwned,
      'checkout/node_modules': rootOwned,
      'checkout/cli/node_modules': rootOwned,
      home: rootOwned,
    });
    prepare(OWNER, files, ownership);
    expect(readFileSync(files.passwd, 'utf8')).toContain(
      'factorydeck:x:1234:1235:',
    );
    expect(calls).toEqual([
      'chown checkout/node_modules 1234:1235',
      'chown app/node_modules 1234:1235',
      'chown checkout/cli/node_modules 1234:1235',
      'chown app/cli/node_modules 1234:1235',
      'chown home 1234:1235',
    ]);
  });
});

describe('the start of the app service', () => {
  function steps(codes: Record<string, number>): {
    calls: string[];
    steps: Parameters<typeof start>[1];
  } {
    const calls: string[] = [];
    return {
      calls,
      steps: {
        prepare: (owner) => {
          calls.push(`prepare ${String(owner.uid)}`);
        },
        run: (args) => {
          calls.push(args[0] ?? '');
          return Promise.resolve(codes[args[0] ?? ''] ?? 0);
        },
        forwardPorts: () => {
          calls.push('forward');
          return Promise.resolve();
        },
      },
    };
  }

  it('prepares, installs, forwards the ports, then runs pnpm dev and returns its code', async () => {
    const { calls, steps: start1 } = steps({ dev: 143 });
    await expect(start(OWNER, start1)).resolves.toBe(143);
    expect(calls).toEqual(['prepare 1234', 'install', 'forward', 'dev']);
  });

  it('runs the install with the locked versions', async () => {
    const args: string[][] = [];
    await start(undefined, {
      prepare: () => undefined,
      run: (command) => {
        args.push(command);
        return Promise.resolve(0);
      },
      forwardPorts: () => Promise.resolve(),
    });
    expect(args[0]).toBe(INSTALL);
  });

  it('stops with pnpm install’s code when the install fails', async () => {
    const { calls, steps: start1 } = steps({ install: 1 });
    await expect(start(OWNER, start1)).resolves.toBe(1);
    expect(calls).toEqual(['prepare 1234', 'install']);
  });

  it('prepares nothing when the commands keep the container’s identity', async () => {
    const { calls, steps: start1 } = steps({});
    await expect(start(undefined, start1)).resolves.toBe(0);
    expect(calls).toEqual(['install', 'forward', 'dev']);
  });
});
