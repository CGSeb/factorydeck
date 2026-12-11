import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, within } from 'storybook/test';
import { surfaceFrame } from './components/story-frame.ts';
import { CATEGORY_COLORS } from './design/palette.ts';
import {
  noSkillUsage,
  reviewUsage,
  someSkills,
  unpricedUsage,
  writeSpecUsage,
} from './skill-fixtures.ts';
import { SkillShareBar } from './SkillShareBar.tsx';

const meta = {
  component: SkillShareBar,
  decorators: [
    (Story) => (
      <>
        <p>Above the chart</p>
        <Story />
      </>
    ),
    surfaceFrame,
  ],
  args: { skills: someSkills },
} satisfies Meta<typeof SkillShareBar>;

export default meta;

type Story = StoryObj<typeof meta>;

function segments(canvasElement: HTMLElement): HTMLElement[] {
  return [
    ...canvasElement.querySelectorAll<HTMLElement>('[data-share-segment]'),
  ];
}

export const SmallAndLarge: Story = {
  name: 'Small and large shares',
  play: async ({ canvasElement }) => {
    await expect(
      within(canvasElement).getByRole('img', {
        name: 'Tokens of skill sessions by skill: kit:write-spec 80%, kit:review 20%, deploy 0%',
      }),
    ).toBeVisible();
    const parts = segments(canvasElement);
    await expect(parts.map((part) => part.textContent)).toEqual([
      'kit:write-spec · 80%',
      'kit:review · 20%',
      '',
    ]);
    await expect(parts.map((part) => part.title)).toEqual([
      'kit:write-spec · 2.4M tokens · 80%',
      'kit:review · 610.0K tokens · 20%',
      'deploy · 4.0K tokens · 0%',
    ]);
    const rows = within(canvasElement)
      .getAllByRole('row')
      .map((row) => [...row.children].map((cell) => cell.textContent));
    await expect(rows[0]).toEqual(['kit:write-spec', '2.4M tokens', '80%']);
  },
};

export const SmallAndLargeDark: Story = {
  ...SmallAndLarge,
  name: 'Small and large shares, dark',
  globals: { theme: 'dark' },
};

export const ManySkills: Story = {
  name: 'More skills than colours',
  args: {
    skills: Array.from({ length: 10 }, (_, index) => ({
      ...writeSpecUsage,
      skill: `skill-${String(index)}`,
      tokens: 10_000 - index * 100,
    })),
  },
  play: async ({ canvasElement }) => {
    const parts = segments(canvasElement);
    await expect(parts).toHaveLength(10);
    await expect(parts[8]?.style.background).toBe(parts[0]?.style.background);
    await expect(CATEGORY_COLORS).toHaveLength(8);
  },
};

export const NoTokens: Story = {
  name: 'No skill tokens',
  args: {
    skills: [
      { ...reviewUsage, tokens: 0 },
      { ...unpricedUsage, tokens: 0 },
      noSkillUsage,
    ],
  },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).queryByRole('img')).toBeNull();
    await expect(segments(canvasElement)).toHaveLength(0);
  },
};
