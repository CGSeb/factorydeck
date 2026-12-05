// @vitest-environment happy-dom
/// <reference types="vite/client" />
import { readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { SLICE_COUNT, sliceOf, storyFiles } from './stories-slice.tsx';

/** Files of `src/ui` that are not components: entry points mount the app, test helpers have no story. */
const WITHOUT_STORY = new Set(['main', 'stories-slice']);

function componentsWithoutStory(): string[] {
  const files = readdirSync(import.meta.dirname, { recursive: true }).map(
    String,
  );
  return files
    .filter((file) => /^[^.]+\.tsx$/.test(file.split('/').at(-1) ?? ''))
    .map((file) => file.replace(/\.tsx$/, ''))
    .filter(
      (name) =>
        !WITHOUT_STORY.has(name) && !files.includes(`${name}.stories.tsx`),
    );
}

describe('component library', () => {
  it('has a story for every component', () => {
    expect(componentsWithoutStory()).toEqual([]);
  });

  it('puts every story file in one slice and fills every slice', () => {
    const slices = storyFiles.map((file) => sliceOf(file));
    expect(
      slices.every(
        (slice) =>
          Number.isInteger(slice) && slice >= 1 && slice <= SLICE_COUNT,
      ),
    ).toBe(true);
    for (let slice = 1; slice <= SLICE_COUNT; slice++) {
      expect(slices).toContain(slice);
    }
  });
});
