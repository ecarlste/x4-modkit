/**
 * `x4-modkit/testing`: builds fake installs on disk, with real `.cat/.dat`
 * pairs, `content.xml` and `version.dat`, so tests run without the game.
 *
 * The pieces compose: `layer()` describes one layer's files (loose, catalogs,
 * `subst_` catalogs, `content.xml`, raw extras), `diff()` and `contentXml()`
 * write file contents, and `fakeInstall()` lays vanilla plus any extensions
 * out in a temp folder that is removed on dispose (`await using`).
 */
import { createHash } from "node:crypto";
import { mkdir, mkdtempDisposable, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { closeCatalogs } from "./sources.ts";

/** A file's contents: text is written as UTF-8, bytes as they are. */
export type FileContent = string | Uint8Array;

/** Files keyed by their path relative to a folder or catalog, with forward slashes. */
export type Files = Record<string, FileContent>;

/** One layer's files. Every part is optional and they combine freely. */
export type LayerSpec = {
  /** Loose files under the layer folder. */
  loose?: Files;
  /** Catalogs in order: `01.cat`, `02.cat`… for vanilla, `ext_01.cat`, `ext_02.cat`… for an extension. */
  catalogs?: Files[];
  /** `subst_01.cat`, `subst_02.cat`… (extensions). */
  subst?: Files[];
  /** The layer's `content.xml` (extensions), usually from `contentXml()`. */
  content?: string;
  /** Files written verbatim under the layer folder, e.g. a `_sig.cat` or a deliberately broken catalog. */
  raw?: Files;
};

/** The catalog line time the builders use when none is given. */
export const FIXTURE_MTIME = 1796169600;

/** Describes one layer. Identity today; it exists so call sites read as `layer({ … })` and can gain defaults. */
export function layer(spec: LayerSpec = {}): LayerSpec {
  return spec;
}

/** Builds one catalog pair: `.cat` lines `path size time md5`, and the `.dat` bytes back to back. */
export function buildCatalog(files: Files, options: { mtime?: number } = {}): { cat: string; dat: Uint8Array } {
  const mtime = options.mtime ?? FIXTURE_MTIME;
  const parts = Object.entries(files).map(([path, content]) => [path, toBytes(content)] as const);
  const cat = parts
    .map(([path, bytes]) => `${path} ${bytes.length} ${mtime} ${createHash("md5").update(bytes).digest("hex")}\n`)
    .join("");
  return { cat, dat: Buffer.concat(parts.map(([, bytes]) => bytes)) };
}

/** Writes a catalog pair as `<folder>/<name>.cat` and `<folder>/<name>.dat`. */
export async function writeCatalog(folder: string, name: string, files: Files): Promise<void> {
  const { cat, dat } = buildCatalog(files);
  await mkdir(folder, { recursive: true });
  await writeFile(join(folder, `${name}.cat`), cat);
  await writeFile(join(folder, `${name}.dat`), dat);
}

/** Writes loose files under `folder`, creating subfolders. */
export async function writeFiles(folder: string, files: Files): Promise<void> {
  for (const [path, content] of Object.entries(files)) {
    const target = join(folder, path);
    await mkdir(dirname(target), { recursive: true });
    await writeFile(target, toBytes(content));
  }
}

/** Writes a layer into `folder`. `vanilla` names catalogs `NN.cat`; otherwise they are `ext_NN.cat`. */
export async function writeLayer(folder: string, spec: LayerSpec, options: { vanilla?: boolean } = {}): Promise<void> {
  await mkdir(folder, { recursive: true });
  await writeFiles(folder, spec.loose ?? {});
  const prefix = options.vanilla ? "" : "ext_";
  for (const [i, files] of (spec.catalogs ?? []).entries()) await writeCatalog(folder, `${prefix}${pad(i + 1)}`, files);
  for (const [i, files] of (spec.subst ?? []).entries()) await writeCatalog(folder, `subst_${pad(i + 1)}`, files);
  if (spec.content !== undefined) await writeFile(join(folder, "content.xml"), spec.content);
  await writeFiles(folder, spec.raw ?? {});
}

export type InstallSpec = {
  /** The contents of `version.dat`. Default `"800"`. */
  version?: string;
  /** The base game at the install root. */
  vanilla?: LayerSpec;
  /** Extensions keyed by folder name under `extensions/`. */
  extensions?: Record<string, LayerSpec>;
};

/** Writes a whole install into `root`. */
export async function writeInstall(root: string, spec: InstallSpec): Promise<void> {
  await writeLayer(root, spec.vanilla ?? {}, { vanilla: true });
  await writeFile(join(root, "version.dat"), `${spec.version ?? "800"}\r\n`);
  for (const [folder, ext] of Object.entries(spec.extensions ?? {})) {
    await writeLayer(join(root, "extensions", folder), ext);
  }
}

export type FakeInstall = AsyncDisposable & {
  /** The install root. */
  path: string;
  /** The folder of the extension named `folder`. */
  extension(folder: string): string;
};

/** Builds an install in a new temp folder, removed when disposed. */
export async function fakeInstall(spec: InstallSpec = {}): Promise<FakeInstall> {
  const dir = await mkdtempDisposable(join(tmpdir(), "x4-install-"));
  try {
    await writeInstall(dir.path, spec);
  } catch (error) {
    await dir.remove();
    throw error;
  }
  return {
    path: dir.path,
    extension: (folder) => join(dir.path, "extensions", folder),
    [Symbol.asyncDispose]: async () => {
      await closeCatalogs(dir.path);
      // Retried: on Windows a game exe can stay locked (EBUSY) for a moment after its process exits.
      await rm(dir.path, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
    },
  };
}

export type ContentDependency = string | { id?: string; version?: string; name?: string; optional?: boolean };

export type ContentSpec = {
  id: string;
  version?: string;
  name?: string;
  /** A content id, or the full attributes. `{ version }` without `id` is a game-version dependency. */
  dependencies?: ContentDependency[];
};

/** Writes a `content.xml`: `<content id version name><dependency …/>…</content>`. */
export function contentXml(spec: ContentSpec): string {
  const deps = (spec.dependencies ?? []).map((dep) => {
    const d = typeof dep === "string" ? { id: dep } : dep;
    return `  <dependency${attrs({ id: d.id, version: d.version, name: d.name, optional: d.optional ? "true" : undefined })}/>\n`;
  });
  const head = attrs({ id: spec.id, version: spec.version ?? "100", name: spec.name ?? spec.id });
  return `<?xml version="1.0" encoding="utf-8"?>\n<content${head}>\n${deps.join("")}</content>\n`;
}

/** One diff op. `content` is raw XML (or text) placed inside the op element. */
export type DiffOp = {
  op: "add" | "replace" | "remove";
  sel: string;
  content?: string;
  /** Any string, so tests can write the invalid ones (`"append"`, `"bogus"`). */
  pos?: "before" | "after" | "prepend" | (string & {});
  type?: string;
  if?: string;
  /** `true` writes `silent="true"`; a string is written as is (e.g. `"1"`). */
  silent?: boolean | string;
};

/** Writes a diff file: `<diff>` with one element per op, in order. */
export function diff(...ops: DiffOp[]): string {
  const body = ops.map((o) => {
    const a = attrs({ sel: o.sel, pos: o.pos, type: o.type, if: o.if, silent: o.silent === true ? "true" : o.silent || undefined });
    return o.content === undefined ? `  <${o.op}${a}/>\n` : `  <${o.op}${a}>${o.content}</${o.op}>\n`;
  });
  return `<?xml version="1.0" encoding="utf-8"?>\n<diff>\n${body.join("")}</diff>\n`;
}

function attrs(values: Record<string, string | undefined>): string {
  return Object.entries(values)
    .filter((e): e is [string, string] => e[1] !== undefined)
    .map(([k, v]) => ` ${k}="${v.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll('"', "&quot;")}"`)
    .join("");
}

function toBytes(content: FileContent): Uint8Array {
  return typeof content === "string" ? Buffer.from(content, "utf8") : content;
}

function pad(n: number): string {
  return String(n).padStart(2, "0");
}
