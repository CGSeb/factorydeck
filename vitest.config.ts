import { configDefaults, defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    /** Anchored to the root, so a run from inside one of these worktrees still finds its own tests. */
    exclude: [...configDefaults.exclude, '.claude/worktrees/**'],
    /** Database test files each create and migrate a scratch database in their hooks, all at once: a loaded CI runner needs more than the default 10 s. */
    hookTimeout: 30_000,
    globalSetup: ['src/test/global-setup.ts'],
    setupFiles: ['src/test/setup.ts'],
    css: { include: [/src\/ui\/design\/[\w-]+\.css/] },
    coverage: {
      provider: 'v8',
      include: ['src/**/*.{ts,tsx}', 'cli/src/**/*.ts', 'scripts/**/*.ts'],
      exclude: [
        '**/*.test.{ts,tsx}',
        '**/*.stories.tsx',
        '**/test/**',
        '**/*fixtures.ts',
        '**/*-fixture.ts',
        '**/*-story.ts',
        '**/story-*.ts',
        '**/stories-slice.tsx',
        '**/*-harness.ts',
      ],
      reporter: ['lcov', 'text-summary'],
    },
  },
});
