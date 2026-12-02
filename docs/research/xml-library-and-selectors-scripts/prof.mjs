import { createRequire } from 'node:module';
import fs from 'node:fs';
const rb = createRequire('/home/ecarlste/workspace/x4-swi-bounty-hunter/package.json');
const { DOMParser } = rb('@xmldom/xmldom');
const xpath = rb('xpath');
const text = fs.readFileSync('/mnt/e/x4-dev/reference/x4-8.00/base/libraries/wares.xml', 'utf8').replace(/^﻿/, '');
const doc = new DOMParser().parseFromString(text, 'text/xml');
for (let i = 0; i < 3; i++) xpath.select("/wares/ware[@id='paintmod_0098']", doc);
