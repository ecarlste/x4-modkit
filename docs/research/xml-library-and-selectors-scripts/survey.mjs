// Survey of <diff> ops: forms of sel/if, attributes used, diff.xsd conformance, xpath parse.
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
const require = createRequire('/home/ecarlste/workspace/x4-swi-bounty-hunter/package.json');
const { DOMParser } = require('@xmldom/xmldom');
const xpath = require('xpath');

const groups = JSON.parse(process.argv[2]); // {label: [dirs]}

// diff.xsd entities, translated (\i -> name start char, \c -> name char), anchored
const ncname = "[A-Za-z_][-A-Za-z0-9._]*";
const qname = `(${ncname}:)?${ncname}`;
const aname = `@${qname}`;
const pos = "\\[\\d+\\]";
const attr = `\\[${aname}='(.)*'\\]|\\[${aname}="(.)*"\\]`;
const valueq = `\\[(${qname}|\\.)="(.)*"\\]`;
const value = `\\[(${qname}|\\.)='(.)*'\\]|${valueq}`;
const cond = `${attr}|${value}|${pos}`;
const step = `(${qname}|\\*)(${cond})*`;
const arg = qname;
const fn = `(not\\(${arg}\\)|boolean\\(${arg}\\)|true\\(\\)|false\\(\\)|name\\(\\)|root\\((${arg})?\\)|position\\(\\)|last\\(\\))`;
const func = `\\[${fn}\\]`;
const piq = `processing-instruction\\(("${ncname}")\\)`;
const pi = `processing-instruction\\(('${ncname}')?\\)|${piq}`;
const id = `id\\(('${ncname}')?\\)|id\\(("${ncname}")?\\)`;
const com = "comment\\(\\)", text = "text\\(\\)", nspa = `namespace::${ncname}`;
const cnodes = `(${text}(${pos})?)|(${com}(${pos})?)|((${pi})(${pos})?)`;
const child = `(${cnodes}|(${step}(${func})?))`;
const last = `(${child}|${aname}|${nspa})`;
const P = `(/|//)?((${id})(((/|//)${step})*((/|//)${last}))?|(${step}(/|//))*(${last}))`;
const PA = `(/|//)?((${id})(((/|//)${step})*((/|//)${child}))?|(${step}(/|//))*(${child}))`;
const PC = `(${PA}|not\\(${PA}\\)|${fn})`;
const re = (s) => new RegExp(`^(?:${s})$`, 's');
const XSD = { xpath: re(P), 'xpath-add': re(PA), 'xpath-cond': re(PC) };

function features(s) {
  const f = [];
  const strip = s.replace(/'[^']*'|"[^"]*"/g, (m) => (m[0] === '"' ? '"S"' : "'S'"));
  if (/^\/\//.test(s)) f.push('leading //'); else if (/^\//.test(s)) f.push('leading /'); else f.push('relative/other start');
  if (/.\/\//.test(strip.slice(1))) f.push('mid //');
  if (/\/@[\w.:-]+\s*$/.test(strip)) f.push('final /@attr');
  if (/\[\s*\d+\s*\]/.test(strip)) f.push('[n]');
  if (/\[\s*@[\w.:-]+\s*=\s*'S'\s*\]/.test(strip)) f.push("[@a='v']");
  if (/"S"/.test(strip)) f.push('double-quoted literal');
  if (/\[\s*@[\w.:-]+\s*\]/.test(strip)) f.push('[@a] exists');
  if (/\[\s*[A-Za-z_][\w.-]*(\/[\w.@-]+)*\s*=\s*['"]S['"]\s*\]/.test(strip)) f.push("[child(/..)='v']");
  if (/\[\s*\.\s*=/.test(strip)) f.push("[.='v']");
  if (/\[\s*[A-Za-z_][\w.-]*(\/[A-Za-z_][\w.-]*)*\s*\]/.test(strip) && !/\[\s*(not|last|position|true|false)\b/.test(strip.match(/\[\s*[A-Za-z_][\w.-]*/)?.[0] ?? '')) f.push('[child] exists');
  if (/\band\b/.test(strip)) f.push('and');
  if (/\bor\b/.test(strip)) f.push('or');
  if (/\bnot\s*\(/.test(strip)) f.push('not()');
  const fns = [...strip.matchAll(/([A-Za-z-]+)\s*\(/g)].map((m) => m[1]).filter((n) => n !== 'not');
  for (const n of new Set(fns)) f.push(`fn ${n}()`);
  if (/!=|<|>/.test(strip)) f.push('!= / < / >');
  if (/\*/.test(strip)) f.push('*');
  if (/\|/.test(strip)) f.push('| union');
  if (/\.\./.test(strip)) f.push('..');
  if (/::/.test(strip)) f.push('axis::');
  if (/\[[^\]]*\]\s*\[/.test(strip)) f.push('chained predicates');
  return f;
}

function xmlFiles(dir) {
  const out = [];
  const walk = (d) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      if (e.name === 'node_modules' || e.name.startsWith('.')) continue;
      const p = path.join(d, e.name);
      if (e.isDirectory()) walk(p);
      else if (e.name.endsWith('.xml')) out.push(p);
    }
  };
  if (fs.existsSync(dir)) walk(dir);
  return out;
}

const result = {};
for (const [label, dirs] of Object.entries(groups)) {
  const r = { files: 0, ops: {}, attrs: {}, pos: {}, type: {}, silent: {}, selFeatures: {}, ifFeatures: {}, xsdFail: [], xpathFail: [], ifSamples: [], oddSamples: [], textOps: 0, multiReplace: 0 };
  const bump = (o, k) => (o[k] = (o[k] ?? 0) + 1);
  for (const dir of dirs) for (const file of xmlFiles(dir)) {
    const text = fs.readFileSync(file, 'utf8');
    if (!/<diff[\s>]/.test(text)) continue;
    let doc;
    try { doc = new DOMParser({ onError: () => {} }).parseFromString(text, 'text/xml'); } catch { continue; }
    const root = doc.documentElement;
    if (!root || root.tagName !== 'diff') continue;
    r.files++;
    for (const op of Array.from(root.childNodes).filter((n) => n.nodeType === 1)) {
      bump(r.ops, op.tagName);
      for (const a of Array.from(op.attributes)) bump(r.attrs, `${op.tagName}@${a.name}`);
      const sel = op.getAttribute('sel') ?? '';
      if (op.hasAttribute('pos')) bump(r.pos, op.getAttribute('pos'));
      if (op.hasAttribute('type')) bump(r.type, op.getAttribute('type').startsWith('@') ? '@name' : op.getAttribute('type'));
      if (op.hasAttribute('silent')) bump(r.silent, op.getAttribute('silent'));
      const kids = Array.from(op.childNodes);
      if (kids.every((k) => k.nodeType !== 1) && op.tagName !== 'remove' && !op.hasAttribute('type') && !/\/@[\w.:-]+$/.test(sel)) r.textOps++;
      if (op.tagName === 'replace' && kids.filter((k) => k.nodeType === 1).length > 1) r.multiReplace++;
      for (const f of features(sel)) bump(r.selFeatures, f);
      const kind = op.tagName === 'add' ? 'xpath-add' : 'xpath';
      if (!XSD[kind].test(sel)) r.xsdFail.push(`${path.basename(file)} <${op.tagName}> ${sel}`);
      try { xpath.parse(sel); } catch (e) { r.xpathFail.push(`${path.basename(file)}: ${sel} (${e.message})`); }
      if (op.hasAttribute('if')) {
        const c = op.getAttribute('if');
        for (const f of features(c)) bump(r.ifFeatures, f);
        if (r.ifSamples.length < 15) r.ifSamples.push(c);
        if (!XSD['xpath-cond'].test(c)) r.xsdFail.push(`${path.basename(file)} if= ${c}`);
        try { xpath.parse(c); } catch (e) { r.xpathFail.push(`if ${c} (${e.message})`); }
      }
      const fs_ = features(sel);
      if (fs_.some((x) => /fn |and|\*|\||\.\.|axis|!=|relative|\[\.=/.test(x)) && r.oddSamples.length < 25) r.oddSamples.push(`<${op.tagName}> ${sel}`);
    }
  }
  r.xsdFailCount = r.xsdFail.length;
  r.xsdFail = r.xsdFail.slice(0, 25);
  result[label] = r;
}
console.log(JSON.stringify(result, null, 1));
