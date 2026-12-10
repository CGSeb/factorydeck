import {
  appendFileSync,
  chownSync,
  lchownSync,
  readFileSync,
  readdirSync,
  statSync,
} from 'node:fs';
import { join } from 'node:path';
import { INSTALL, type Owner } from './app.ts';

export const DEPENDENCY_FOLDERS = ['node_modules', join('cli', 'node_modules')];

export interface Layout {
  app: string;
  checkout: string;
  home: string;
  passwd: string;
  group: string;
}

export interface FileOwner extends Owner {
  directory: boolean;
}

export interface Ownership {
  stat(path: string): FileOwner | undefined;
  chown(path: string, uid: number, gid: number): void;
  lchown(path: string, uid: number, gid: number): void;
}

export const nodeOwnership: Ownership = {
  stat: (path) => {
    const stats = statSync(path, { throwIfNoEntry: false });
    return (
      stats && {
        uid: stats.uid,
        gid: stats.gid,
        directory: stats.isDirectory(),
      }
    );
  },
  chown: chownSync,
  lchown: lchownSync,
};

export function own(path: string, owner: Owner, ownership: Ownership): void {
  const stats = ownership.stat(path);
  if (stats?.uid === owner.uid && stats.gid === owner.gid) return;
  ownEntries(path, owner, ownership);
  ownership.chown(path, owner.uid, owner.gid);
}

function ownEntries(folder: string, owner: Owner, ownership: Ownership): void {
  for (const entry of readdirSync(folder, { withFileTypes: true })) {
    const path = join(folder, entry.name);
    ownership.lchown(path, owner.uid, owner.gid);
    if (entry.isDirectory()) ownEntries(path, owner, ownership);
  }
}

export function ownMountPoint(
  path: string,
  owner: Owner,
  ownership: Ownership,
): void {
  const stats = ownership.stat(path);
  if (
    stats?.directory === true &&
    stats.uid === 0 &&
    readdirSync(path).length === 0
  ) {
    ownership.chown(path, owner.uid, owner.gid);
  }
}

function hasId(file: string, id: number): boolean {
  return readFileSync(file, 'utf8')
    .split('\n')
    .some((line) => line.split(':')[2] === String(id));
}

function appendLine(file: string, line: string): void {
  const content = readFileSync(file, 'utf8');
  const separator = content === '' || content.endsWith('\n') ? '' : '\n';
  appendFileSync(file, `${separator}${line}\n`);
}

export function addAccount(owner: Owner, layout: Layout): void {
  if (!hasId(layout.group, owner.gid)) {
    appendLine(layout.group, `factorydeck:x:${String(owner.gid)}:`);
  }
  if (!hasId(layout.passwd, owner.uid)) {
    appendLine(
      layout.passwd,
      `factorydeck:x:${String(owner.uid)}:${String(owner.gid)}::${layout.home}:/bin/sh`,
    );
  }
}

export function prepare(
  owner: Owner,
  layout: Layout,
  ownership: Ownership,
): void {
  addAccount(owner, layout);
  for (const folder of DEPENDENCY_FOLDERS) {
    ownMountPoint(join(layout.checkout, folder), owner, ownership);
    own(join(layout.app, folder), owner, ownership);
  }
  own(layout.home, owner, ownership);
}

export interface StartSteps {
  prepare(owner: Owner): void;
  run(args: string[]): Promise<number>;
  forwardPorts(): Promise<unknown>;
}

export async function start(
  identity: Owner | undefined,
  steps: StartSteps,
): Promise<number> {
  if (identity) steps.prepare(identity);
  const installed = await steps.run(INSTALL);
  if (installed !== 0) return installed;
  await steps.forwardPorts();
  return steps.run(['dev']);
}
