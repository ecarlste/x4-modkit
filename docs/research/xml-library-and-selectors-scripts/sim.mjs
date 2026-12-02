// Apply DLC diffs then SWI diffs (ext02 else ext) to base files; count each SWI op's sel with xpath.
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
const require = createRequire('/home/ecarlste/workspace/x4-swi-bounty-hunter/package.json');
const { DOMParser } = require('@xmldom/xmldom');
const xpath = require('xpath');

const X4 = '/mnt/e/x4-dev/reference/x4-8.00';
const SWI = '/mnt/e/x4-dev/reference/mods/swi-0.91hf1';
const dlcs = fs.readdirSync(X4).filter((d) => d.startsWith('ego_dlc_')).sort();
const parse = (t) => new DOMParser({ onError: () => {} }).parseFromString(t.replace(/^\uFEFF/, ''), 'text/xml');
const els = (n) => Array.from(n.childNodes).filter((c) => c.nodeType === 1);
let timing = { parse: 0, select: 0, ops: 0 };

// Fast document order: index rebuilt lazily after a mutation (xmldom's compareDocumentPosition is O(depth*siblings)).
let order = new WeakMap(); let orderDoc = null; let dirty = true;
const reindex = (doc) => { order = new WeakMap(); let i = 0; const walk = (n) => { order.set(n, i++); if (n.attributes) for (const a of Array.from(n.attributes)) order.set(a, i++); for (let c = n.firstChild; c; c = c.nextSibling) walk(c); }; walk(doc); orderDoc = doc; dirty = false; };
{ const probe = parse('<r/>'); let p = probe.documentElement; while (p && !Object.hasOwn(p, 'compareDocumentPosition')) p = Object.getPrototypeOf(p);
  p.compareDocumentPosition = function (o) { const d = this.ownerDocument ?? this; if (dirty || orderDoc !== d) reindex(d); const a = order.get(this), b = order.get(o); return a === b ? 0 : a < b ? 4 : 2; }; }

function apply(doc, diff, tally) {
  for (const op of els(diff)) {
    dirty = true;
    const sel = op.getAttribute('sel');
    const cond = op.getAttribute('if');
    if (cond) { const r = xpath.select(cond, doc); if (Array.isArray(r) ? r.length === 0 : !r) continue; }
    let nodes;
    const t0 = performance.now();
    try { nodes = xpath.select(sel, doc); } catch (e) { tally?.(op, sel, 'ERR ' + e.message); continue; }
    timing.select += performance.now() - t0; timing.ops++;
    tally?.(op, sel, nodes.length);
    if (nodes.length < 1) continue;
    try {
    const target = nodes[0];
    const content = els(op).map((n) => doc.importNode(n, true));
    if (op.tagName === 'remove') { if (target.nodeType === 2) target.ownerElement.removeAttributeNode(target); else target.parentNode.removeChild(target); }
    else if (op.tagName === 'replace') {
      if (target.nodeType === 2) target.value = op.textContent; else if (content.length) { for (const c of content) target.parentNode.insertBefore(c, target); target.parentNode.removeChild(target); } else target.textContent = op.textContent;
    } else {
      const type = op.getAttribute('type'); if (type?.startsWith('@')) { target.setAttribute(type.slice(1), op.textContent); continue; }
      const pos = op.getAttribute('pos');
      const parent = pos === 'before' || pos === 'after' ? target.parentNode : target;
      const before = pos === 'before' ? target : pos === 'after' ? target.nextSibling : pos === 'prepend' ? target.firstChild : null;
      for (const c of content) parent.insertBefore(c, before);
    }
    } catch (e) { tally?.(op, sel, 'APPLY ' + e.message); }
  }
}

const files = [];
const walk = (d, rel = '') => { for (const e of fs.readdirSync(path.join(d, rel), { withFileTypes: true })) { const r = path.join(rel, e.name); if (e.isDirectory()) walk(d, r); else if (r.endsWith('.xml')) files.push(r); } };
for (const sub of ['ext', 'ext02']) walk(path.join(SWI, sub));
const rels = [...new Set(files)].sort();
const counts = { one: 0, zero: [], many: [], err: [], noTarget: 0 };
for (const rel of rels) {
  const swiFile = fs.existsSync(path.join(SWI, 'ext02', rel)) ? path.join(SWI, 'ext02', rel) : path.join(SWI, 'ext', rel);
  const swiText = fs.readFileSync(swiFile, 'utf8');
  if (!/<diff[\s>]/.test(swiText)) continue;
  const swiDiff = parse(swiText).documentElement;
  if (swiDiff?.tagName !== 'diff') continue;
  let doc = null;
  for (const layer of [X4 + '/base', ...dlcs.map((d) => path.join(X4, d))]) {
    const f = path.join(layer, rel);
    if (!fs.existsSync(f)) continue;
    const t0 = performance.now();
    const d = parse(fs.readFileSync(f, 'utf8'));
    timing.parse += performance.now() - t0;
    if (d.documentElement.tagName === 'diff') { if (doc) apply(doc, d.documentElement); }
    else doc ??= d;
  }
  if (!doc) { counts.noTarget++; continue; }
  apply(doc, swiDiff, (op, sel, n) => {
    const line = `${rel} <${op.tagName}> ${sel}`;
    if (n === 1) counts.one++; else if (n === 0) counts.zero.push(line); else if (typeof n === 'number') counts.many.push(`${line} => ${n}`); else counts.err.push(`${line} ${n}`);
  });
}
console.log(JSON.stringify({ timing, one: counts.one, noTarget: counts.noTarget, zero: counts.zero.length, many: counts.many.length, err: counts.err }, null, 1));
console.log('ZERO:\n' + counts.zero.slice(0, 40).join('\n'));
console.log('MANY:\n' + counts.many.slice(0, 40).join('\n'));
