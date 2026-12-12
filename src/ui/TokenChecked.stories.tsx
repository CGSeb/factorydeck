import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, within } from 'storybook/test';
import { TOKEN_CHECKED, readOnlyWarning } from './git-host-view.ts';
import { TokenChecked } from './TokenChecked.tsx';

const meta = {
  component: TokenChecked,
  args: { text: TOKEN_CHECKED, warning: undefined },
  render: (args) => (
    <div className="fd-project-settings-actions fd-git-host-actions">
      <button type="button" className="fd-control fd-dialog-button">
        Save token
      </button>
      <TokenChecked {...args} />
    </div>
  ),
} satisfies Meta<typeof TokenChecked>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Checked: Story = {
  name: 'Token checked, no warning',
  play: async ({ canvasElement }) => {
    const status = within(canvasElement).getByRole('status');
    await expect(status).toHaveTextContent(TOKEN_CHECKED);
    await expect(status.querySelector('p')).toBeNull();
  },
};

export const GitHubReadOnly: Story = {
  name: 'GitHub token that can only read: warning under the buttons',
  args: { warning: readOnlyWarning('github') },
  play: async ({ canvasElement }) => {
    const status = within(canvasElement).getByRole('status');
    const warning = within(status).getByText(readOnlyWarning('github'));
    await expect(warning.tagName).toBe('P');
    await expect(warning).toHaveClass('fd-tracker-warning');
    await expect(warning).toHaveTextContent(/Give it the repo scope\.$/);
  },
};

export const GitLabReadOnly: Story = {
  name: 'GitLab token that can only read: warning names the api scope',
  args: { warning: readOnlyWarning('gitlab') },
  play: async ({ canvasElement }) => {
    const status = within(canvasElement).getByRole('status');
    await expect(status).toHaveTextContent(/Give it the api scope\.$/);
  },
};

export const Empty: Story = {
  name: 'Nothing checked yet: empty live region, even with a warning',
  args: { text: undefined, warning: readOnlyWarning('github') },
  play: async ({ canvasElement }) => {
    await expect(
      within(canvasElement).getByRole('status'),
    ).toBeEmptyDOMElement();
  },
};
