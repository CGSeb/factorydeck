import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, within } from 'storybook/test';
import { NewTabLink, TokenLinkLines } from './TokenLink.tsx';
import { defaultTokenLink, projectTokenLink } from './token-links.ts';

const meta = {
  component: TokenLinkLines,
  args: { fieldId: 'story-token', link: defaultTokenLink('github.com') },
  render: (args) => (
    <div className="fd-setup-field">
      <label htmlFor={args.fieldId}>Token</label>
      <input
        id={args.fieldId}
        type="password"
        aria-describedby={`${args.fieldId}-hint`}
      />
      <TokenLinkLines {...args} />
    </div>
  ),
} satisfies Meta<typeof TokenLinkLines>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Classic: Story = {
  name: 'Classic GitHub token: link, then its hint describing the field',
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const link = canvas.getByRole('link', {
      name: 'Create a token on GitHub (opens in a new tab)',
    });
    await expect(link).toHaveAttribute(
      'href',
      'https://github.com/settings/tokens/new?scopes=repo&description=FactoryDeck',
    );
    await expect(link).toHaveAttribute('target', '_blank');
    await expect(link).toHaveAttribute('rel', 'noopener noreferrer');
    await expect(link.querySelector('svg, img')).toBeNull();
    await expect(
      within(link).getByText('(opens in a new tab)', { exact: false }),
    ).toHaveClass('fd-visually-hidden');
    await expect(canvas.getByLabelText('Token')).toHaveAccessibleDescription(
      'Classic token with the repo scope.',
    );
  },
};

export const FineGrained: Story = {
  name: 'Fine-grained GitHub token of an owner',
  args: {
    link: projectTokenLink('github.com/example-org/website', 'github') ?? {
      label: '',
      href: '',
      hint: '',
    },
  },
  play: async ({ canvasElement }) => {
    await expect(
      within(canvasElement).getByLabelText('Token'),
    ).toHaveAccessibleDescription(
      'Fine-grained token for example-org: Contents, Issues and Pull requests read and write, Metadata read. Give it access to this repository.',
    );
  },
};

export const GitLab: Story = {
  name: 'GitLab token with the api scope',
  args: { link: defaultTokenLink('gitlab.com') },
  play: async ({ canvasElement }) => {
    await expect(
      within(canvasElement).getByRole('link', {
        name: 'Create a token on GitLab (opens in a new tab)',
      }),
    ).toBeVisible();
  },
};

export const InASentence: Story = {
  name: 'New-tab link inside a sentence',
  render: () => (
    <p className="fd-dialog-text">
      <NewTabLink href="https://linear.app/settings/account/security">
        Create a personal Linear API key
      </NewTabLink>{' '}
      in Settings › Security & access.
    </p>
  ),
  play: async ({ canvasElement }) => {
    await expect(
      within(canvasElement).getByRole('link', {
        name: 'Create a personal Linear API key (opens in a new tab)',
      }),
    ).toHaveAttribute('target', '_blank');
  },
};
