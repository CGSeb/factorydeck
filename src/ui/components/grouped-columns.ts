export interface GroupColumn {
  key: string;
  label: string;
  numeric?: boolean;
}

export function columnClass(key: string, missing = false): string {
  return missing ? `fd-col-${key} fd-missing` : `fd-col-${key}`;
}
