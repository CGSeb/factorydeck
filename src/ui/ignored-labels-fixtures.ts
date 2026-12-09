import type { FeatureDetail } from '../features/types.ts';
import {
  exportFeature,
  mergedByPersonIssue,
} from './feature-detail-fixtures.ts';

export const IGNORED_TITLE =
  'The workflow status sets the flow state of a Linear or Jira ticket, so a label named like a status is ignored.';

export const ignoringFeature: FeatureDetail = {
  ...exportFeature,
  number: null,
  reference: 'ENG-81',
  issue: {
    status: 'found',
    title: 'Saved views',
    url: 'https://linear.example.com/example/issue/ENG-81',
  },
  ignoredLabels: ['Ready for agent', 'in progress'],
  detail: {
    ...mergedByPersonIssue,
    number: null,
    reference: 'ENG-81',
    title: 'Saved views',
    url: 'https://linear.example.com/example/issue/ENG-81',
    labels: [{ name: 'Ready for agent', color: null }],
  },
};

export const notIgnoringFeature: FeatureDetail = {
  ...ignoringFeature,
  reference: 'ENG-82',
  issue: {
    ...exportFeature.issue,
    status: 'found',
    title: 'Shared views',
    url: 'https://linear.example.com/example/issue/ENG-82',
  },
  ignoredLabels: [],
  detail: { ...mergedByPersonIssue, number: null, reference: 'ENG-82' },
};
