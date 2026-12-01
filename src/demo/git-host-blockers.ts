type Row = Record<string, unknown>;

const GITHUB_REPOSITORY_ID = 'R_example_app';

function blocker(number: number, repositoryId = GITHUB_REPOSITORY_ID): Row {
  return { number, repository: { id: repositoryId } };
}

export function githubBlockers(): {
  repositoryId: string;
  blockedBy: Record<string, Row[]>;
} {
  return {
    repositoryId: GITHUB_REPOSITORY_ID,
    blockedBy: {
      '13': [blocker(12), blocker(11)],
      '15': [blocker(43), blocker(999), blocker(5, 'R_example_lib')],
    },
  };
}
