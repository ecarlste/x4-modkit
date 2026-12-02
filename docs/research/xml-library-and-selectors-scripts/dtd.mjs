// Do xmldom, saxes, fast-xml-parser expand internal-DTD entities (as diff.xsd needs)?
import { createRequire } from 'node:module';
import fs from 'node:fs';
const rb = createRequire('/home/ecarlste/workspace/x4-swi-bounty-hunter/package.json');
const rs = createRequire('/home/ecarlste/workspace/x4-swi-ship-builder/package.json');
const { DOMParser } = rb('@xmldom/xmldom');
const { SaxesParser } = rb('saxes');
const { XMLParser, XMLValidator } = rs('fast-xml-parser');
console.log('fxp version', JSON.parse(fs.readFileSync('/home/ecarlste/workspace/x4-swi-ship-builder/node_modules/fast-xml-parser/package.json','utf8')).version, 'xmldom', JSON.parse(fs.readFileSync('/home/ecarlste/workspace/x4-swi-bounty-hunter/node_modules/@xmldom/xmldom/package.json','utf8')).version);

const tiny = `<?xml version="1.0"?><!DOCTYPE r [<!ENTITY a "X"><!ENTITY b "&a;Y">]><r v="&b;">&b;</r>`;
const xsd = fs.readFileSync('/mnt/e/x4-dev/reference/x4-8.00/base/libraries/diff.xsd', 'utf8').replace(/^﻿/, '');

function xmldom(t) {
  const errs = [];
  const d = new DOMParser({ onError: (l, m) => errs.push(`${l}: ${m}`) }).parseFromString(t, 'text/xml');
  return { errs: errs.slice(0, 2), d };
}
function saxes(t, opts = {}) {
  const p = new SaxesParser({ xmlns: true, ...opts });
  const out = { text: '', attrs: [], err: null };
  p.on('text', (x) => (out.text += x));
  p.on('opentag', (n) => out.attrs.push(...Object.values(n.attributes).map((a) => a.value)));
  p.on('error', (e) => { out.err ??= e.message; });
  try { p.write(t).close(); } catch (e) { out.err ??= e.message; }
  return out;
}
function fxp(t, opts = {}) {
  try {
    const o = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: '', ...opts }).parse(t);
    return { o, valid: XMLValidator.validate(t) };
  } catch (e) { return { err: e.message }; }
}

console.log('--- tiny');
{ const { errs, d } = xmldom(tiny); console.log('xmldom', errs, JSON.stringify(d.documentElement?.textContent), d.documentElement?.getAttribute('v')); }
console.log('saxes', saxes(tiny));
console.log('fxp default', JSON.stringify(fxp(tiny)));
console.log('fxp processEntities+htmlEntities?', JSON.stringify(fxp(tiny, { processEntities: true })));

console.log('--- diff.xsd: pattern for type xpath');
const pick = (vals) => vals.find((v) => v.length > 200)?.slice(0, 80);
{ const { errs, d } = xmldom(xsd); const pats = Array.from(d.getElementsByTagName('xs:pattern')).map((p) => p.getAttribute('value')); console.log('xmldom errs', errs, 'first pattern:', pats[0]?.slice(0, 80)); }
{ const s = saxes(xsd); console.log('saxes err', s.err, 'pattern attr sample', s.attrs.find((a) => a.includes('ncname') || a.length > 100)?.slice(0, 80)); }
{ const s = saxes(xsd, { }); }
{ const r = fxp(xsd); console.log('fxp', r.err ?? JSON.stringify(r.o?.['xs:schema']?.['xs:simpleType']?.[0]?.['xs:restriction']?.['xs:pattern'])?.slice(0, 120), 'valid', JSON.stringify(r.valid)); }
