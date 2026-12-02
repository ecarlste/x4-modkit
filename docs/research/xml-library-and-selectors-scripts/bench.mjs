// Parse speed + source positions + xpath select speed on big base files.
import { createRequire } from 'node:module';
import fs from 'node:fs';
const rs = createRequire('/home/ecarlste/workspace/x4-swi-ship-builder/package.json');
const rb = createRequire('/home/ecarlste/workspace/x4-swi-bounty-hunter/package.json');
const { XMLParser, XMLValidator } = rs('fast-xml-parser');
const { DOMParser } = rb('@xmldom/xmldom');
const { SaxesParser } = rb('saxes');
const xpath = rb('xpath');
const B = '/mnt/e/x4-dev/reference/x4-8.00/base/';
const files = process.argv.slice(2);
const time = (f, n = 3) => { let best = Infinity, r; for (let i = 0; i < n; i++) { const t = performance.now(); r = f(); best = Math.min(best, performance.now() - t); } return [best.toFixed(0), r]; };
for (const rel of files) {
  const text = fs.readFileSync(B + rel, 'utf8').replace(/^﻿/, '');
  const mb = (Buffer.byteLength(text) / 1e6).toFixed(1);
  const [tSax] = time(() => { const p = new SaxesParser({ xmlns: true }); let n = 0; p.on('opentag', () => n++); p.write(text).close(); return n; });
  const [tDom, doc] = time(() => new DOMParser({ onError: (l, m) => { throw new Error(m); } }).parseFromString(text, 'text/xml'));
  const [tVal] = time(() => XMLValidator.validate(text));
  const fxp = new XMLParser({ preserveOrder: true, ignoreAttributes: false, attributeNamePrefix: '', parseTagValue: false, parseAttributeValue: false, trimValues: false });
  const [tFxp] = time(() => fxp.parse(text));
  const root = doc.documentElement;
  const firstId = xpath.select1('/*/*[@id][last()]/@id', doc)?.value;
  const sel = firstId ? `/${root.tagName}/*[@id='${firstId}']` : `//${root.tagName}`;
  const [tSel, hits] = time(() => xpath.select(sel, doc).length);
  const [tDesc] = time(() => xpath.select(`//*[@id='${firstId}']`, doc).length);
  const el = xpath.select1(sel, doc);
  console.log(`${rel} ${mb}MB elements=${doc.getElementsByTagName('*').length} | saxes ${tSax}ms, xmldom ${tDom}ms, fxp validate ${tVal}ms + parse ${tFxp}ms | xpath child-id ${tSel}ms (${hits}), //*[@id] ${tDesc}ms | xmldom pos of match: line ${el?.lineNumber} col ${el?.columnNumber}`);
}
