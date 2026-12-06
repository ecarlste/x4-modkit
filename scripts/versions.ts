// Every place the release version lives. `npm run release` sets them all;
// release.yml and a test check they agree (ADR 0002: lockstep versions).
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

type Json = Record<string, any>;

type Place = {
  file: string;
  what: string;
  get: (json: Json) => unknown;
  set: (json: Json, version: string) => void;
  /** The value this place holds for a version. */
  expect: (version: string) => string;
};

const plain = (v: string) => v;
const pluginEntry = (json: Json) => (json.plugins as Json[]).find((p) => p.name === "x4-modkit")!;

/** A workspace package's version and its exact dependency on core, in its package.json and in package-lock.json. */
function packagePlaces(folder: string, dependsOnCore: boolean): Place[] {
  const entry = (j: Json) => j.packages[folder] as Json;
  return [
    { file: `${folder}/package.json`, what: "version", get: (j) => j.version, set: (j, v) => void (j.version = v), expect: plain },
    { file: "package-lock.json", what: `${folder} version`, get: (j) => entry(j).version, set: (j, v) => void (entry(j).version = v), expect: plain },
    ...(dependsOnCore
      ? [
          {
            file: `${folder}/package.json`,
            what: "dependencies.x4-modkit",
            get: (j: Json) => j.dependencies["x4-modkit"],
            set: (j: Json, v: string) => void (j.dependencies["x4-modkit"] = v),
            expect: plain,
          },
          {
            file: "package-lock.json",
            what: `${folder} dependencies.x4-modkit`,
            get: (j: Json) => entry(j).dependencies["x4-modkit"],
            set: (j: Json, v: string) => void (entry(j).dependencies["x4-modkit"] = v),
            expect: plain,
          },
        ]
      : []),
  ];
}

export const VERSION_PLACES: Place[] = [
  ...packagePlaces("packages/core", false),
  ...packagePlaces("packages/mcp", true),
  ...packagePlaces("packages/runner", true),
  {
    file: "plugin/.claude-plugin/plugin.json",
    what: "version",
    get: (j) => j.version,
    set: (j, v) => void (j.version = v),
    expect: plain,
  },
  {
    file: "plugin/.mcp.json",
    what: "x4-modkit server pin",
    get: (j) => (j.mcpServers["x4-modkit"].args as string[]).find((a) => a.startsWith("x4-mod-mcp@")),
    set: (j, v) => {
      const args = j.mcpServers["x4-modkit"].args as string[];
      args[args.findIndex((a) => a.startsWith("x4-mod-mcp@"))] = `x4-mod-mcp@${v}`;
    },
    expect: (v) => `x4-mod-mcp@${v}`,
  },
  {
    file: ".claude-plugin/marketplace.json",
    what: "x4-modkit version",
    get: (j) => pluginEntry(j).version,
    set: (j, v) => void (pluginEntry(j).version = v),
    expect: plain,
  },
  {
    file: ".claude-plugin/marketplace.json",
    what: "x4-modkit source.ref",
    get: (j) => pluginEntry(j).source.ref,
    set: (j, v) => void (pluginEntry(j).source.ref = `v${v}`),
    expect: (v) => `v${v}`,
  },
];

const read = (root: string, file: string) => JSON.parse(readFileSync(join(root, file), "utf8")) as Json;

/** Each place whose value doesn't match `version`, as "file what: value". */
export function versionMismatches(root: string, version: string): string[] {
  return VERSION_PLACES.flatMap((p) => {
    const value = p.get(read(root, p.file));
    return value === p.expect(version) ? [] : [`${p.file} ${p.what}: ${String(value)} (expected ${p.expect(version)})`];
  });
}

/** Sets every place to `version`, rewriting each file once (2-space JSON, trailing newline). */
export function setVersions(root: string, version: string): string[] {
  const files = [...new Set(VERSION_PLACES.map((p) => p.file))];
  for (const file of files) {
    const json = read(root, file);
    for (const p of VERSION_PLACES) if (p.file === file) p.set(json, version);
    writeFileSync(join(root, file), `${JSON.stringify(json, null, 2)}\n`);
  }
  return files;
}
