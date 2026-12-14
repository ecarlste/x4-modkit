// The test profile: a numbered profile the runner owns outright, prepared before every launch.
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { SaxesParser } from "saxes";
import { VANILLA_ID, type Stack } from "x4-modkit";

/** The log file name every launch passes with `-logfile`. */
export const DEBUG_LOG = "debuglog.txt";

/** The `config.xml` setting that turns Protected UI Mode off, so the game loads a mod's Lua. */
const UI_SAFE_MODE_OFF = "<uisafemode>false</uisafemode>";

/** The test profile's folder under the profile root. */
export function profileFolder(profileRoot: string, profileId: string): string {
  return join(profileRoot, profileId);
}

/**
 * Prepares the test profile for a launch of `stack`: rewrites its
 * `content.xml` whole, every extension in the install listed, the stack's and
 * `alsoOn` (the test extension, the harness) on and every other off; leaves
 * a `config.xml` with `uisafemode` false, forcing it in one the game wrote and
 * keeping every other setting, or writing a minimal one when there is none,
 * since X4 doesn't reliably write its own (Protected UI Mode would refuse every
 * mod's Lua); and deletes the last launch's debug log, so a missing log means
 * this launch wrote none.
 */
export function prepareTestProfile(folder: string, stack: Stack, alsoOn: string[] = []): void {
  mkdirSync(folder, { recursive: true });
  const on = new Set([...stack.layers.map((l) => l.id).filter((id) => id !== VANILLA_ID), ...alsoOn]);
  const ids = [...new Set([...installedExtensionIds(stack.install), ...on])].sort();
  const lines = ids.map((id) => `  <extension id="${escapeAttribute(id)}" enabled="${on.has(id)}"/>`);
  replaceFile(join(folder, "content.xml"), ['<?xml version="1.0" encoding="utf-8"?>', "<content>", ...lines, "</content>", ""].join("\n"));

  const config = join(folder, "config.xml");
  if (existsSync(config)) {
    const text = readFileSync(config, "utf8");
    const forced = /<uisafemode>[^<]*<\/uisafemode>/.test(text)
      ? text.replace(/<uisafemode>[^<]*<\/uisafemode>/, UI_SAFE_MODE_OFF)
      : text.replace(/(\s*)(<\/[^>]+>\s*)$/, `$1  ${UI_SAFE_MODE_OFF}$1$2`);
    if (forced !== text) replaceFile(config, forced);
  } else {
    // As X4 writes its own: the same declaration and `<root>`, with only this setting.
    replaceFile(config, ['<?xml version="1.0" encoding="UTF-8"?>', "<root>", `  ${UI_SAFE_MODE_OFF}`, "</root>", ""].join("\n"));
  }
  rmSync(join(folder, DEBUG_LOG), { force: true });
}

/** The content id of every extension folder in the install, from its `content.xml`. */
function installedExtensionIds(install: string): string[] {
  const extensions = join(install, "extensions");
  let entries;
  try {
    entries = readdirSync(extensions, { withFileTypes: true });
  } catch {
    return [];
  }
  return entries.filter((e) => e.isDirectory()).flatMap((e) => contentId(join(extensions, e.name)) ?? []);
}

/** The content id in `folder`'s `content.xml`, if it has one. */
export function contentId(folder: string): string | undefined {
  let id: string | undefined;
  const parser = new SaxesParser();
  parser.on("opentag", (node) => {
    if (node.name === "content") id ??= (node.attributes as Record<string, string>).id;
  });
  try {
    parser.write(readFileSync(join(folder, "content.xml"), "utf8")).close();
  } catch {
    // No content.xml, or a broken one: the game doesn't load it either.
  }
  return id || undefined;
}

function replaceFile(path: string, text: string): void {
  const tmp = `${path}.${process.pid}.tmp`;
  writeFileSync(tmp, text);
  renameSync(tmp, path);
}

function escapeAttribute(text: string): string {
  return text.replaceAll("&", "&amp;").replaceAll('"', "&quot;").replaceAll("<", "&lt;");
}
