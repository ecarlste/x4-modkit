#!/usr/bin/env node
// Rule-5 scan for issue #28. Reads an X4 install read-only and prints a JSON
// report of non-diff files whose game path already exists in a lower layer.
//
// Usage: node scan.mjs "<X4 install dir>" > report.json
//
// Layers, bottom to top: base (01..09.cat), then the tested extensions in
// dependency order (ties by folder name). Within an extension: loose files,
// then ext_NN.cat in ascending NN (later catalog wins, catalogs beat loose).
// subst_ catalogs (rule 6) and *_sig catalogs are skipped. Extensions outside
// the tested stack are ignored.
import { readFileSync, readdirSync, statSync, openSync, readSync, closeSync, existsSync } from "node:fs";
import { join, relative, sep } from "node:path";

const ROOT = process.argv[2];
if (!ROOT) throw new Error("usage: node scan.mjs <install dir>");
const EXT_DIR = join(ROOT, "extensions");
const TESTED = (folder) => folder.startsWith("ego_dlc_") || folder === "starwarsmod_m1";
const KNOWN = new Set(["libraries", "index", "t", "md", "aiscripts"]);

// ---- catalogs -------------------------------------------------------------
function readCatalog(catPath) {
  const datPath = catPath.replace(/\.cat$/, ".dat");
  const entries = [];
  let offset = 0;
  for (const line of readFileSync(catPath, "utf8").split(/\r?\n/)) {
    if (!line.trim()) continue;
    // <path> <size> <mtime> <md5>; path may contain spaces, so parse from the right.
    const parts = line.split(" ");
    const size = Number(parts.at(-3));
    const path = parts.slice(0, -3).join(" ");
    entries.push({ path, size, src: { kind: "dat", file: datPath, offset, size } });
    offset += size;
  }
  return entries;
}

function walk(dir, base, out) {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) walk(full, base, out);
    else out.push({ path: relative(base, full).split(sep).join("/"), size: statSync(full).size, src: { kind: "loose", file: full } });
  }
}

function readHead(src, max = 65536) {
  if (src.kind === "loose") {
    const b = readFileSync(src.file);
    return b.subarray(0, Math.min(max, b.length));
  }
  const n = Math.min(max, src.size);
  const buf = Buffer.alloc(n);
  const fd = openSync(src.file, "r");
  try { readSync(fd, buf, 0, n, src.offset); } finally { closeSync(fd); }
  return buf;
}

function rootElement(src) {
  const total = src.kind === "loose" ? statSync(src.file).size : src.size;
  if (total === 0) return "(empty)";
  let max = 65536;
  for (;;) {
    let s = readHead(src, max).toString("utf8").replace(/^﻿/, "");
    // Strip XML declaration, processing instructions, comments, doctype.
    s = s.replace(/<\?[\s\S]*?\?>/g, "").replace(/<!--[\s\S]*?-->/g, "").replace(/<!DOCTYPE[^>]*>/gi, "");
    const m = s.match(/<([A-Za-z_][\w.:-]*)/);
    if (m) return m[1];
    if (max >= total) return null;
    max *= 4;
  }
}

// ---- layers ---------------------------------------------------------------
function numbered(dir, re) {
  return readdirSync(dir).filter((f) => re.test(f)).sort((a, b) => Number(a.match(re)[1]) - Number(b.match(re)[1]));
}

function baseLayer() {
  const files = new Map();
  for (const cat of numbered(ROOT, /^(\d+)\.cat$/)) for (const e of readCatalog(join(ROOT, cat))) files.set(e.path.toLowerCase(), e);
  return { name: "base", id: null, files };
}

function extLayer(folder) {
  const dir = join(EXT_DIR, folder);
  const files = new Map();
  const loose = [];
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) walk(full, dir, loose);
  }
  // Root-level loose files (content.xml, ui.xml, signatures, catalogs) are
  // extension metadata, not game paths; only files in subfolders count.
  for (const e of loose) files.set(e.path.toLowerCase(), e);
  for (const cat of numbered(dir, /^ext_(\d+)\.cat$/)) for (const e of readCatalog(join(dir, cat))) files.set(e.path.toLowerCase(), e);
  return { name: folder, files };
}

function extensionOrder() {
  const meta = readdirSync(EXT_DIR).filter(TESTED).map((folder) => {
    const xml = readFileSync(join(EXT_DIR, folder, "content.xml"), "utf8");
    const id = xml.match(/<content\b[^>]*\bid="([^"]*)"/)[1];
    const deps = [...xml.matchAll(/<dependency\b[^>]*\bid="([^"]*)"/g)].map((m) => m[1]);
    return { folder, id, deps };
  });
  const byId = new Map(meta.map((m) => [m.id, m]));
  const done = new Set();
  const order = [];
  const pending = [...meta].sort((a, b) => a.folder.localeCompare(b.folder));
  while (pending.length) {
    const i = pending.findIndex((m) => m.deps.every((d) => !byId.has(d) || done.has(d)));
    if (i < 0) throw new Error("dependency cycle");
    const [m] = pending.splice(i, 1);
    done.add(m.id);
    order.push(m);
  }
  return order;
}

// ---- scan -----------------------------------------------------------------
const order = extensionOrder();
const layers = [baseLayer(), ...order.map((m) => extLayer(m.folder))];
const extIndex = new Map(order.map((m, i) => [m.folder.toLowerCase(), i + 1]));

// Resolve a file to its target: (target layer index, path inside target).
function target(layerIdx, path) {
  const m = path.match(/^extensions\/([^/]+)\/(.+)$/i);
  if (m) {
    const t = extIndex.get(m[1].toLowerCase());
    if (t === undefined) return null; // targets an extension outside the stack
    return { t, path: m[2] };
  }
  return { t: 0, path };
}

// Lower stack for a target extension t (as seen from layerIdx): the target's
// own files plus everything below it. For t = 0 (a game path) it is every
// layer below layerIdx that writes that game path.
function lowerHits(layerIdx, tgt) {
  const key = tgt.path.toLowerCase();
  const hits = [];
  if (tgt.t === 0) {
    for (let i = 0; i < layerIdx; i++) if (layers[i].files.has(key)) hits.push({ layer: layers[i].name, e: layers[i].files.get(key) });
  } else {
    // The target extension's own copy, plus base/lower layers at that game path.
    for (let i = 0; i <= tgt.t; i++) if (layers[i].files.has(key)) hits.push({ layer: layers[i].name, e: layers[i].files.get(key) });
    // Earlier patches of the same target from other extensions.
    const pkey = `extensions/${layers[tgt.t].name}/${key}`;
    for (let i = tgt.t + 1; i < layerIdx; i++) if (layers[i].files.has(pkey)) hits.push({ layer: layers[i].name, e: layers[i].files.get(pkey) });
  }
  return hits;
}

const top = (p) => (p.includes("/") ? p.split("/")[0].toLowerCase() : "(root)");
const xmlHits = [];
const nonXml = {};
const diffXml = {};
for (let li = 1; li < layers.length; li++) {
  for (const [, e] of layers[li].files) {
    const tgt = target(li, e.path);
    if (!tgt) continue;
    const hits = lowerHits(li, tgt);
    if (!hits.length) continue;
    const folder = top(tgt.path);
    const label = folder; // top folder of the game path inside the target
    if (!/\.xml$/i.test(e.path)) {
      nonXml[label] = (nonXml[label] ?? 0) + 1;
      continue;
    }
    const root = rootElement(e.src);
    if (root === "diff") { diffXml[label] = (diffXml[label] ?? 0) + 1; continue; }
    const lower = hits.map((h) => ({ layer: h.layer, root: rootElement(h.e.src), size: h.e.size, source: h.e.src.kind }));
    xmlHits.push({
      layer: layers[li].name,
      path: e.path,
      target: layers[tgt.t].name,
      folder,
      known: KNOWN.has(folder),
      root,
      source: e.src.kind,
      lower,
      // Compare against every lower non-diff, non-empty file at the path.
      sameRoot: lower.filter((l) => l.root !== "diff" && l.root !== "(empty)").map((l) => l.root).every((r) => r === root),
      lowerAllEmpty: lower.every((l) => l.root === "(empty)"),
    });
  }
}

const byFolder = {};
for (const h of xmlHits) {
  const f = (byFolder[h.folder] ??= { known: h.known, count: 0, sameRoot: 0, roots: {}, byLayer: {} });
  f.count++;
  if (h.sameRoot) f.sameRoot++;
  if (h.lowerAllEmpty) f.lowerAllEmpty = (f.lowerAllEmpty ?? 0) + 1;
  f.roots[h.root] = (f.roots[h.root] ?? 0) + 1;
  f.byLayer[h.layer] = (f.byLayer[h.layer] ?? 0) + 1;
}

console.log(JSON.stringify({
  order: layers.map((l) => l.name),
  fileCounts: Object.fromEntries(layers.map((l) => [l.name, l.files.size])),
  nonDiffXmlByFolder: byFolder,
  diffXmlCollisionsByFolder: diffXml,
  nonXmlCollisionsByFolder: nonXml,
  nonDiffXml: xmlHits,
}, null, 2));
