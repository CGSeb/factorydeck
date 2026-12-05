export interface FreeDatabase {
  name: string;
  url: string;
  drop: () => Promise<void>;
}

const free = new Map<string, FreeDatabase[]>();

export function takeFreeDatabase(variant: string): FreeDatabase | undefined {
  return free.get(variant)?.pop();
}

export function putFreeDatabase(variant: string, database: FreeDatabase): void {
  free.set(variant, [...(free.get(variant) ?? []), database]);
}

export async function dropFreeDatabases(): Promise<void> {
  const databases = [...free.values()].flat();
  free.clear();
  await Promise.all(databases.map((database) => database.drop()));
}
