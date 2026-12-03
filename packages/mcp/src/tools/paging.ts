import { ModkitError } from "x4-modkit";
import { z } from "zod";

/** Items per page when a tool's `limit` is not given. */
export const DEFAULT_LIMIT = 50;

/** The `limit` argument of a paged tool. */
export const limitInput = (items: string) =>
  z.number().int().min(1).optional().describe(`${items} per page (default ${DEFAULT_LIMIT}).`);

/** The `cursor` argument of a paged tool. */
export const cursorInput = z.string().optional().describe("A nextCursor from an earlier call with the same arguments.");

/** A position in a paged result: named non-negative integers. */
export type Position = Record<string, number>;

/** An opaque cursor for a position: base64url JSON. */
export function encodeCursor(position: Position): string {
  return Buffer.from(JSON.stringify(position)).toString("base64url");
}

/**
 * The position a cursor names, with every one of `keys` a non-negative
 * integer that `valid` accepts. Throws `invalid-cursor` otherwise.
 */
export function decodeCursor<K extends string>(
  cursor: string,
  keys: readonly K[],
  valid: (position: Record<K, number>) => boolean,
): Record<K, number> {
  try {
    const p = JSON.parse(Buffer.from(cursor, "base64url").toString()) as Record<string, unknown>;
    if (keys.every((k) => Number.isInteger(p[k]) && (p[k] as number) >= 0) && valid(p as Record<K, number>)) {
      return p as Record<K, number>;
    }
  } catch {
    // Not base64url JSON.
  }
  throw invalidCursor(cursor);
}

export function invalidCursor(cursor: string): ModkitError<"invalid-cursor"> {
  return new ModkitError("invalid-cursor", { cursor }, `cursor ${JSON.stringify(cursor)} is not one this query returned`);
}

/**
 * Pages several lists in step: each page holds the next `limit` items of
 * every list. The cursor carries each list's offset and length, so a cursor
 * from a different result (other lengths) is `invalid-cursor`.
 */
export function pageLists<L extends Record<string, readonly unknown[]>>(
  lists: L,
  limit: number,
  cursor: string | undefined,
): { pages: { [K in keyof L]: L[K] }; nextCursor?: string } {
  const names = Object.keys(lists);
  const lengths = names.map((k) => lists[k]!.length);
  const keys = names.flatMap((_, i) => [`o${i}`, `n${i}`]);
  const at =
    cursor === undefined
      ? Object.fromEntries(names.flatMap((_, i) => [[`o${i}`, 0], [`n${i}`, lengths[i]]]))
      : decodeCursor(cursor, keys, (p) => names.every((_, i) => p[`n${i}`] === lengths[i] && p[`o${i}`]! <= lengths[i]!));
  const pages = Object.fromEntries(names.map((k, i) => [k, lists[k]!.slice(at[`o${i}`], at[`o${i}`]! + limit)]));
  const next = Object.fromEntries(names.flatMap((_, i) => [[`o${i}`, Math.min(at[`o${i}`]! + limit, lengths[i]!)], [`n${i}`, lengths[i]!]]));
  const more = names.some((_, i) => next[`o${i}`]! < lengths[i]!);
  return { pages: pages as unknown as { [K in keyof L]: L[K] }, ...(more ? { nextCursor: encodeCursor(next) } : {}) };
}
