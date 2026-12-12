import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import { chooseOption } from './components/select-test.ts';
import { GitHostSection } from './GitHostSection.tsx';
import {
  githubNoToken,
  pendingTokenSave,
  savedToken,
  selfHostedUnknown,
  selfHostedWithToken,
  tokenRemoverOf,
  tokenSaverOf,
} from './git-host-token-fixtures.ts';
import { GitHostHarness, saveTyped } from './git-host-story.ts';
import type { ListedProject } from './projects-api.ts';
import { expectNoTokenLink, expectTokenLink } from './token-link-story.ts';
import { projectTokenLink } from './token-links.ts';

const gitlabCom: ListedProject = {
  ...githubNoToken,
  remote: 'gitlab.com/example-group/website',
  gitHost: 'gitlab',
};

function linkOf(project: ListedProject, kind: 'github' | 'gitlab') {
  const link = projectTokenLink(project.remote, kind);
  if (link === undefined) throw new Error('No link');
  return link;
}

const meta = {
  component: GitHostSection,
  args: {
    project: githubNoToken,
    secretKey: true,
    saveToken: fn(tokenSaverOf(savedToken)),
    removeToken: fn(tokenRemoverOf({ status: 'removed' })),
    onSaved: fn(),
    onChanged: fn(),
  },
  render: (args) => <GitHostHarness {...args} />,
} satisfies Meta<typeof GitHostSection>;

export default meta;

type Story = StoryObj<typeof meta>;

export const OnGitHubCom: Story = {
  name: 'Link on github.com: a fine-grained token for the owner',
  play: async ({ canvasElement, args }) => {
    await expectTokenLink(canvasElement, linkOf(githubNoToken, 'github'));
    const link = within(canvasElement).getByRole('link', {
      name: 'Create a token on GitHub (opens in a new tab)',
    });
    link.addEventListener('click', (event) => {
      event.preventDefault();
    });
    await userEvent.click(link);
    await expect(within(canvasElement).getByLabelText('Token')).toHaveValue('');
    await expect(args.onChanged).not.toHaveBeenCalledWith(true);
  },
};

export const OnGitLabCom: Story = {
  name: 'Link on gitlab.com: a token with the api scope',
  args: { project: gitlabCom },
  play: async ({ canvasElement }) => {
    await expectTokenLink(canvasElement, linkOf(gitlabCom, 'gitlab'));
  },
};

export const OtherHostChosen: Story = {
  name: 'Link on another host: none on Choose…, shown once a kind is chosen',
  args: { project: selfHostedUnknown },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await expectNoTokenLink(canvasElement);
    await chooseOption(canvas.getByLabelText('Host'), 'gitlab');
    await expectTokenLink(canvasElement, linkOf(selfHostedUnknown, 'gitlab'));
    await chooseOption(canvas.getByLabelText('Host'), 'github');
    await expectTokenLink(canvasElement, linkOf(selfHostedUnknown, 'github'));
    await expect(args.saveToken).not.toHaveBeenCalled();
  },
};

export const OtherHostStored: Story = {
  name: 'Link on another host with its stored kind',
  args: { project: selfHostedWithToken },
  play: async ({ canvasElement }) => {
    await expectTokenLink(canvasElement, linkOf(selfHostedWithToken, 'gitlab'));
  },
};

export const WithoutSecretKey: Story = {
  name: 'Link shown without FACTORYDECK_SECRET_KEY',
  args: { secretKey: false },
  play: async ({ canvasElement }) => {
    await expectTokenLink(canvasElement, linkOf(githubNoToken, 'github'));
  },
};

export const WhileChecking: Story = {
  name: 'Link kept while Save token runs',
  args: { saveToken: fn(pendingTokenSave()) },
  play: async ({ canvasElement }) => {
    await saveTyped(canvasElement);
    await within(canvasElement).findByRole('button', { name: 'Checking…' });
    await expect(
      within(canvasElement).getByRole('link', {
        name: 'Create a token on GitHub (opens in a new tab)',
      }),
    ).toBeVisible();
  },
};
