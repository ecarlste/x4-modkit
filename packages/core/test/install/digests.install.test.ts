/**
 * Committed digests of the real stack's merge, keyed by the X4 and SWI
 * versions: a SHA-256 of a few merged files, the op-outcome counts per layer,
 * and the files that aren't well-formed. A hash holds no game content, so
 * `digests.json` can be committed. A change in core's merge shows up here as
 * a changed digest; when the change is intended, rewrite them with
 * `npm run test:install -- --update-digests` and commit the diff.
 */
import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { expect, test } from "vitest";
import { isModkitError, mergedXml } from "x4-modkit";
import { mergeEveryShippedFile, versionKey } from "./real-stack.ts";

const DIGESTS = new URL("./digests.json", import.meta.url);

/** The merged files whose hashes are kept: files SWI patches heavily, one of each kind. */
const HASHED = [
  "libraries/wares.xml",
  "libraries/jobs.xml",
  "libraries/factions.xml",
  "libraries/god.xml",
  "index/macros.xml",
  "aiscripts/move.seekenemies.xml",
  "md/notifications.xml",
];

type Digest = {
  files: Record<string, string>;
  outcomes: Record<string, Record<string, number>>;
  unparsed: string[];
};

async function digest(): Promise<Digest> {
  const results = await mergeEveryShippedFile();
  const files: Record<string, string> = {};
  for (const path of HASHED) {
    const file = results.find((r) => r.file?.gamePath === path)?.file;
    files[path] = file ? createHash("sha256").update(mergedXml(file, { provenance: true })).digest("hex") : "not merged";
  }
  const outcomes: Record<string, Record<string, number>> = {};
  for (const o of results.flatMap((r) => r.file?.outcomes ?? [])) {
    const layer = (outcomes[o.at.layer] ??= {});
    layer[o.kind] = (layer[o.kind] ?? 0) + 1;
  }
  const unparsed = results.filter((r) => isModkitError(r.error, "install-xml-parse")).map((r) => r.gamePath);
  return { files, outcomes: sortKeys(outcomes), unparsed: unparsed.sort() };
}

test("the merge matches the committed digests for this install's versions", async () => {
  const key = await versionKey();
  const actual = await digest();
  const committed = JSON.parse(await readFile(DIGESTS, "utf8").catch(() => "{}")) as Record<string, Digest>;

  if (process.env.X4_MODKIT_UPDATE_DIGESTS) {
    committed[key] = actual;
    await writeFile(DIGESTS, `${JSON.stringify(sortKeys(committed), null, 2)}\n`);
    console.log(`digests: wrote "${key}" to ${DIGESTS.pathname}`);
    return;
  }
  expect(committed[key], `no digests for "${key}": run npm run test:install -- --update-digests`).toBeDefined();
  expect(actual).toEqual(committed[key]);
});

function sortKeys<T extends Record<string, unknown>>(record: T): T {
  return Object.fromEntries(
    Object.entries(record)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([k, v]) => [k, v && typeof v === "object" && !Array.isArray(v) ? sortKeys(v as Record<string, unknown>) : v]),
  ) as T;
}
