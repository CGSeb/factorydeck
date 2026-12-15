import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const folder = path.join(import.meta.dirname, 'runner-setup');

function specifiers(source: string): string[] {
  const found: string[] = [];
  for (const match of source.matchAll(
    /\b(?:from|import)[ (]['"]([^'"\n]+)['"]/g,
  )) {
    found.push(match[1] ?? '');
  }
  return found;
}

describe('runner setup as shipped in the runner image', () => {
  it('reads every specifier form', () => {
    expect(
      specifiers(
        [
          "import a from './a.ts';",
          'import {\n  b,\n} from "../../src/b.ts";',
          "await import('./c.ts');",
          "import 'node:process';",
        ].join('\n'),
      ),
    ).toEqual(['./a.ts', '../../src/b.ts', './c.ts', 'node:process']);
  });

  it('imports only Node built-ins and files of its own folder', async () => {
    const outside: string[] = [];
    for (const name of await readdir(folder)) {
      if (!name.endsWith('.ts')) continue;
      const source = await readFile(path.join(folder, name), 'utf8');
      for (const specifier of specifiers(source)) {
        if (specifier.startsWith('node:')) continue;
        const target = path.resolve(folder, specifier);
        if (specifier.startsWith('.') && path.dirname(target) === folder) {
          continue;
        }
        outside.push(`${name}: ${specifier}`);
      }
    }
    expect(outside).toEqual([]);
  });
});
