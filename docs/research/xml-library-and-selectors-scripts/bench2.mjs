// xpath vs ship-builder patch.ts select cost on wares.xml / sound_library.xml
import { createRequire } from 'node:module';
import fs from 'node:fs';
const rb = createRequire('/home/ecarlste/workspace/x4-swi-bounty-hunter/package.json');
const { DOMParser } = rb('@xmldom/xmldom');
const xpath = rb('xpath');
const { parseXml } = await import('/home/ecarlste/workspace/x4-swi-ship-builder/extract/xml.ts');
const { applyPatch } = await import('/home/ecarlste/workspace/x4-swi-ship-builder/extract/patch.ts');
const B = '/mnt/e/x4-dev/reference/x4-8.00/base/libraries/';
const t = (f) => { const s = performance.now(); const r = f(); return [(performance.now() - s).toFixed(1), r]; };
for (const [file, root, tag] of [['wares.xml', 'wares', 'ware'], ['sound_library.xml', 'sounds', 'sound']]) {
  const text = fs.readFileSync(B + file, 'utf8').replace(/^﻿/, '');
  const doc = new DOMParser().parseFromString(text, 'text/xml');
  const kids = doc.documentElement.childNodes.length;
  const ids = xpath.select(`/${root}/${tag}/@id`, doc).map((a) => a.value);
  const id = ids[Math.floor(ids.length / 2)];
  const sels = [`/${root}/${tag}[@id='${id}']`, `//${tag}[@id='${id}']`, `/${root}/${tag}[@id='${id}']/@id`];
  for (const s of sels) { const [ms, r] = t(() => xpath.select(s, doc).length); console.log(file, `children=${kids}`, 'xpath', s, ms + 'ms', r); }
  // manual DOM walk for comparison
  const [ms] = t(() => Array.from(doc.documentElement.childNodes).filter((n) => n.nodeType === 1 && n.getAttribute('id') === id).length);
  console.log(file, 'manual xmldom child scan', ms + 'ms');
  const tree = parseXml(text, file);
  const diff = parseXml(`<diff><replace sel="/${root}/${tag}[@id='${id}']/@id">${id}</replace><replace sel="//${tag}[@id='${id}']/@id">${id}</replace></diff>`, 'd');
  const [pms] = t(() => applyPatch(tree, diff, 'd'));
  console.log(file, 'ship-builder applyPatch (2 ops incl. //)', pms + 'ms');
  // 200 ops
  const many = parseXml(`<diff>${ids.slice(0, 200).map((i) => `<replace sel="/${root}/${tag}[@id='${i}']/@id">${i}</replace>`).join('')}</diff>`, 'd');
  const [p2] = t(() => applyPatch(tree, many, 'd'));
  const [x2] = t(() => ids.slice(0, 20).forEach((i) => xpath.select(`/${root}/${tag}[@id='${i}']`, doc)));
  console.log(file, `ship-builder 200 id ops ${p2}ms; xpath 20 id selects ${x2}ms`);
}
