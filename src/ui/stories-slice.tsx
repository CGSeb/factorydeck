// @vitest-environment happy-dom
/// <reference types="vite/client" />
import { createHash } from 'node:crypto';
import { type ReactRenderer, composeStories } from '@storybook/react';
import { act, cleanup, render } from '@testing-library/react';
import axe from 'axe-core';
import type { ComposedStoryFn } from 'storybook/internal/types';
import { clearAllMocks } from 'storybook/test';
import { afterEach, describe, expect, it } from 'vitest';

export const SLICE_COUNT = 6;

type StoryModule = Parameters<typeof composeStories>[0];
type ComposedStory = ComposedStoryFn<ReactRenderer>;

const loaders = import.meta.glob<StoryModule>('./**/*.stories.tsx');

export const storyFiles = Object.keys(loaders);

export function sliceOf(file: string, count = SLICE_COUNT): number {
  const digest = createHash('sha1')
    .update(file.replace(/^\.\//, ''))
    .digest('hex');
  return (Number.parseInt(digest.slice(0, 8), 16) % count) + 1;
}

export async function testStorySlice(
  slice: number,
  count = SLICE_COUNT,
): Promise<void> {
  const files = Object.entries(loaders).filter(
    ([file]) => sliceOf(file, count) === slice,
  );
  const stories = (
    await Promise.all(
      files.map(async ([file, loadModule]) => {
        const module = await loadModule();
        return Object.entries<ComposedStory>(composeStories(module)).map(
          ([name, Story]): [string, ComposedStory] => [
            `${file} ${name}`,
            Story,
          ],
        );
      }),
    )
  ).flat();

  describe('component library', () => {
    afterEach(() => {
      cleanup();
      clearAllMocks();
      window.localStorage.clear();
      window.sessionStorage.clear();
    });

    it.each(stories)(
      '%s renders, plays and has no accessibility issue',
      async (_, Story) => {
        const { container } = await act(() => render(<Story />));
        await Story.play?.({ canvasElement: container });
        expect(container.textContent).not.toBe('');
        // happy-dom computes no colours, so contrast is checked by eye in Storybook, not here.
        const { violations } = await axe.run(container, {
          rules: { 'color-contrast': { enabled: false } },
        });
        expect(violations.map(({ id }) => id)).toEqual([]);
      },
    );
  });
}
