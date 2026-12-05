import childProcess from 'node:child_process';
import fs from 'node:fs/promises';
import { syncBuiltinESMExports } from 'node:module';

const root = process.env['HOME'] ?? '';
const { execFile } = childProcess;
const { readdir } = fs;

process.env['WSL_DISTRO_NAME'] = 'Ubuntu';

Object.assign(childProcess, {
  execFile: (command: string, ...rest: unknown[]): unknown => {
    if (command !== '/mnt/c/Windows/System32/cmd.exe') {
      return Reflect.apply(execFile, childProcess, [command, ...rest]);
    }
    const done = rest.at(-1);
    if (typeof done === 'function') {
      Reflect.apply(done, undefined, [null, 'C:\\Users\\dev\r\n']);
    }
    return undefined;
  },
});

Object.assign(fs, {
  readdir: (folder: string, ...rest: unknown[]): unknown => {
    if (folder.startsWith(root)) {
      return Reflect.apply(readdir, fs, [folder, ...rest]);
    }
    process.stderr.write(`read outside the test folder: ${folder}\n`);
    return Promise.resolve([]);
  },
});

syncBuiltinESMExports();
