import { createRequire } from 'node:module';
const rs = createRequire('/home/ecarlste/workspace/x4-swi-ship-builder/package.json');
const rb = createRequire('/home/ecarlste/workspace/x4-swi-bounty-hunter/package.json');
const { XMLParser } = rs('fast-xml-parser');
const { DOMParser } = rb('@xmldom/xmldom');
const t = `<!DOCTYPE r [<!ENTITY a "X">]><r v="&a;">&a;</r>`;
for (const o of [{}, { processEntities: true }, { processEntities: true, htmlEntities: true }])
  console.log('fxp', JSON.stringify(o), JSON.stringify(new XMLParser({ ignoreAttributes: false, attributeNamePrefix: '', ...o }).parse(t)));
console.log('fxp preserveOrder (ship-builder opts)', JSON.stringify(new XMLParser({ preserveOrder: true, ignoreAttributes: false, attributeNamePrefix: '', parseTagValue: false, parseAttributeValue: false, trimValues: false }).parse(t)));
const d = new DOMParser({ onError: () => {} }).parseFromString(t, 'text/xml');
console.log('xmldom', d.documentElement.textContent, d.documentElement.getAttribute('v'), d.doctype && d.doctype.internalSubset);
