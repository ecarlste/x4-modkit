// Every place the release version lives. `npm run release` sets them all;
// release.yml and a test check they agree (ADR 0002: lockstep versions).
// Most live in JSON files; a text place is a pin written in prose, such as an agent prompt's.
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

type Json = Record<string, any>;

type JsonPlace = {
  file: string;
  what: string;
  text?: false;
  get: (json: Json) => unknown;
  set: (json: Json, version: string) => void;
  /** The value this place holds for a version. */
  expect: (version: string) => string;
};

type TextPlace = {
  file: string;
  what: string;
  text: true;
  get: (text: string) => unknown;
  set: (text: string, version: string) => string;
  expect: (version: string) => string;
};

type Place = JsonPlace | TextPlace;

/** Every `<pkg>@<version>` in a text file, which must all name the release: one pin, however often the text repeats it. */
function textPin(file: string, pkg: string): TextPlace {
  const pin = new RegExp(`${pkg}@\\d+\\.\\d+\\.\\d+(?:-[0-9A-Za-z.-]+)?`, "g");
  return {
    file,
    what: "runner pin",
    text: true,
    get: (text) => {
      const pins = [...new Set(text.match(pin) ?? [])];
      return pins.length === 1 ? pins[0] : pins.length ? pins.join(", ") : "none";
    },
    set: (text, v) => text.replace(pin, `${pkg}@${v}`),
    expect: (v) => `${pkg}@${v}`,
  };
}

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
  // The game-test runner subagent calls `npx -y x4-mod-runner@<version>`, pinned like the MCP server.
  textPin("plugin/agents/game-test-runner.md", "x4-mod-runner"),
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

const readText = (root: string, file: string) => readFileSync(join(root, file), "utf8");
const read = (root: string, file: string) => JSON.parse(readText(root, file)) as Json;
const isText = (p: Place): p is TextPlace => p.text === true;

/** Each place whose value doesn't match `version`, as "file what: value". */
export function versionMismatches(root: string, version: string): string[] {
  return VERSION_PLACES.flatMap((p) => {
    const value = isText(p) ? p.get(readText(root, p.file)) : p.get(read(root, p.file));
    return value === p.expect(version) ? [] : [`${p.file} ${p.what}: ${String(value)} (expected ${p.expect(version)})`];
  });
}

/** Sets every place to `version`, rewriting each file once (JSON as 2-space JSON with a trailing newline, text as it was). */
export function setVersions(root: string, version: string): string[] {
  const files = [...new Set(VERSION_PLACES.map((p) => p.file))];
  for (const file of files) {
    const places = VERSION_PLACES.filter((p) => p.file === file);
    if (places.every(isText)) {
      writeFileSync(join(root, file), places.reduce((text, p) => p.set(text, version), readText(root, file)));
      continue;
    }
    const json = read(root, file);
    for (const p of places) if (!isText(p)) p.set(json, version);
    writeFileSync(join(root, file), `${JSON.stringify(json, null, 2)}\n`);
  }
  return files;
}
