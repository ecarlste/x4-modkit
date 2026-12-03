/**
 * Normalises a path to a game path: lowercase, forward slashes, no leading
 * slash. Every lookup goes through this, so it is case-insensitive everywhere.
 */
export function toGamePath(path: string): string {
  return path.replaceAll("\\", "/").replace(/^\/+/, "").toLowerCase();
}
