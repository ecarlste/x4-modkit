// Does xpath get fast if document order comes from a precomputed index instead of xmldom's compareDocumentPosition?
import { createRequire } from 'node:module';
import fs from 'node:fs';
const rb = createRequire('/home/ecarlste/workspace/x4-swi-bounty-hunter/package.json');
const { DOMParser } = rb('@xmldom/xmldom');
const xpath = rb('xpath');
const text = fs.readFileSync('/mnt/e/x4-dev/reference/x4-8.00/base/libraries/wares.xml', 'utf8').replace(/^﻿/, '');
const doc = new DOMParser().parseFromString(text, 'text/xml');
const sel = "/wares/ware[@id='paintmod_0098']";
let t = performance.now(); xpath.select(sel, doc); console.log('stock', (performance.now() - t).toFixed(1), 'ms');
// index
const order = new Map(); let i = 0;
const walk = (n) => { order.set(n, i++); if (n.attributes) for (const a of Array.from(n.attributes)) order.set(a, i++); for (let c = n.firstChild; c; c = c.nextSibling) walk(c); };
walk(doc);
const proto = Object.getPrototypeOf(Object.getPrototypeOf(doc.documentElement));
const NodeProto = (() => { let p = doc.documentElement; while (p && !Object.hasOwn(p, 'compareDocumentPosition')) p = Object.getPrototypeOf(p); return p; })();
NodeProto.compareDocumentPosition = function (other) { const a = order.get(this), b = order.get(other); return a === b ? 0 : a < b ? 4 : 2; };
t = performance.now(); const r = xpath.select(sel, doc); console.log('indexed order', (performance.now() - t).toFixed(1), 'ms', r.length);
t = performance.now(); for (let k = 0; k < 200; k++) xpath.select(`/wares/ware[${k + 1}]/@id`, doc); console.log('200 selects', (performance.now() - t).toFixed(1), 'ms');
t = performance.now(); xpath.select("//ware[@id='paintmod_0098']", doc); console.log('// select', (performance.now() - t).toFixed(1), 'ms');
