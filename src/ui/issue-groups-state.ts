import { LIST_GROUPS, type ListGroup } from './features-list.ts';
import type { GroupFoldsConfig } from './group-folds.ts';

export const LEGACY_COLLAPSED_GROUPS_KEY = 'factorydeck.features.collapsed';

export const ISSUE_GROUP_FOLDS: GroupFoldsConfig<ListGroup> = {
  page: 'features',
  groups: LIST_GROUPS,
  folded: ['merged', 'closed'],
  legacyKey: LEGACY_COLLAPSED_GROUPS_KEY,
};
