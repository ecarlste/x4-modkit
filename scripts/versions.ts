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

export const VERSION_PLACES: Place[] = [
  { file: "packages/core/package.json", what: "version", get: (j) => j.version, set: (j, v) => void (j.version = v), expect: plain },
  { file: "packages/mcp/package.json", what: "version", get: (j) => j.version, set: (j, v) => void (j.version = v), expect: plain },
  {
    file: "packages/mcp/package.json",
    what: "dependencies.x4-modkit",
    get: (j) => j.dependencies["x4-modkit"],
    set: (j, v) => void (j.dependencies["x4-modkit"] = v),
    expect: plain,
  },
  {
    file: "package-lock.json",
    what: "packages/core version",
    get: (j) => j.packages["packages/core"].version,
    set: (j, v) => void (j.packages["packages/core"].version = v),
    expect: plain,
  },
  {
    file: "package-lock.json",
    what: "packages/mcp version",
    get: (j) => j.packages["packages/mcp"].version,
    set: (j, v) => void (j.packages["packages/mcp"].version = v),
    expect: plain,
  },
  {
    file: "package-lock.json",
    what: "packages/mcp dependencies.x4-modkit",
    get: (j) => j.packages["packages/mcp"].dependencies["x4-modkit"],
    set: (j, v) => void (j.packages["packages/mcp"].dependencies["x4-modkit"] = v),
    expect: plain,
  },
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
