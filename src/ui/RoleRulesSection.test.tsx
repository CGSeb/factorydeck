// @vitest-environment happy-dom
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { SAVED } from './project-settings-form.ts';
import { someProjects } from './projects-list-fixtures.ts';
import type {
  LoadRoleRules,
  SaveRoleRules,
  SaveRoleRulesOutcome,
  StoredRoleRule,
} from './role-rules-api.ts';
import { customRules, rulesView } from './role-rules-fixtures.ts';
import { RoleRulesSection } from './RoleRulesSection.tsx';
import { SAVE_RULES } from './rules-rows.ts';

const project = someProjects[0];
if (project === undefined) throw new Error('No project fixture');

function heldServer() {
  let stored: StoredRoleRule[] = customRules;
  let lists = 0;
  let holding = false;
  let release: () => void = () => undefined;
  const loadRoleRules: LoadRoleRules = () => {
    lists += 1;
    if (holding) return new Promise(() => undefined);
    return Promise.resolve(rulesView(stored, 0.02));
  };
  const saveRoleRules: SaveRoleRules = (_id, rules) =>
    new Promise<SaveRoleRulesOutcome>((done) => {
      release = () => {
        stored = rules;
        done({ status: 'saved', rules: stored });
      };
    });
  return {
    loadRoleRules,
    saveRoleRules,
    lists: () => lists,
    release: () => {
      holding = true;
      release();
    },
  };
}

function firstName(): string {
  return screen.getByLabelText<HTMLInputElement>('Name of rule 1').value;
}

describe('RoleRulesSection', () => {
  afterEach(cleanup);

  it('shows the saved rules next to Saved when a refresh answered during the save', async () => {
    const server = heldServer();
    render(
      <RoleRulesSection
        project={project}
        loadRoleRules={server.loadRoleRules}
        saveRoleRules={server.saveRoleRules}
      />,
    );
    const field = await screen.findByLabelText('Name of rule 1');
    fireEvent.change(field, { target: { value: 'maker' } });
    fireEvent.click(screen.getByRole('button', { name: SAVE_RULES }));
    const sent = server.lists();
    await waitFor(() => {
      expect(server.lists()).toBeGreaterThan(sent + 1);
    });
    await act(async () => {
      server.release();
      await Promise.resolve();
    });
    await screen.findByText(SAVED);
    const reads = [firstName()];
    for (let frame = 0; frame < 10; frame += 1) {
      // real-time-ok: samples the page over real frames to prove it never flickers; no event marks a frame without a change
      await act(() => new Promise((done) => setTimeout(done, 5)));
      reads.push(firstName());
    }
    expect(new Set(reads)).toEqual(new Set(['maker']));
  });
});
