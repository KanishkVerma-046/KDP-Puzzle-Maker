/**
 * Versioned engine data. Data that changes output (blocklists, letter weights) is kept
 * as numbered constants that are never edited: extending a list adds a new version.
 * Engines use the latest version by default and record it in their settings, so a
 * saved puzzle regenerates identically after the data grows. See CHANGELOG.md.
 */
export type VersionTable<T> = Readonly<Record<number, T>>;

export function latestVersion(table: VersionTable<unknown>): number {
  return Math.max(...Object.keys(table).map(Number));
}

/** The requested version of `table` (default: the latest). Throws on an unknown version. */
export function resolveVersion<T>(
  name: string,
  table: VersionTable<T>,
  requested: number | undefined,
): { version: number; value: T } {
  const version = requested ?? latestVersion(table);
  if (!Number.isInteger(version) || !Object.hasOwn(table, version)) {
    throw new Error(
      `${name} version ${version} does not exist. Known versions: ${Object.keys(table).join(', ')}.`,
    );
  }
  return { version, value: table[version] };
}
