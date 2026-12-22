// Takes the letters of the big names out of Mona Sans at its narrowest and its
// widest cut, so the page can stretch every one of them by hand.
//   node scripts/letters.ts

import { readFile, writeFile } from 'node:fs/promises';
import * as fontkit from 'fontkit';
import subset from 'subset-font';

const NAMES = ['MezonQuark', 'Hushcurve', 'Ciphervale', 'Veiling', 'Patinaa', 'Ballast', 'Maybee', 'Orvane', 'Tracks'];
const WEIGHT = 700;

const file = new URL('../node_modules/@fontsource-variable/mona-sans/files/mona-sans-latin-standard-normal.woff2', import.meta.url);
const font: any = fontkit.create(await subset(await readFile(file), NAMES.join(''), { targetFormat: 'truetype' }));
const cuts = [75, 125].map((wdth) => font.getVariation({ wght: WEIGHT, wdth }));
const em = (v: number) => Math.round((v / font.unitsPerEm) * 1e4) / 1e4;

const shapes: Record<string, unknown[]> = {};
const words: Record<string, number[][]> = {};

for (const name of NAMES) {
  const [narrow, wide] = cuts.map((cut) => cut.layout(name, { liga: false, clig: false, dlig: false, calt: false }));
  words[name] = [...name].map((letter, i) => {
    const [a, b] = [narrow, wide].map((run) => run.glyphs[i].path.commands);
    if (a.length !== b.length || a.some((c: any, k: number) => c.command !== b[k].command)) throw new Error(`${letter} does not stretch`);
    shapes[letter] ??= a.map((c: any, k: number) => [c.command[0], c.args.map(em), b[k].args.map(em)]);
    return [em(narrow.positions[i].xAdvance), em(wide.positions[i].xAdvance)];
  });
}

const out = new URL('../src/data/letters.json', import.meta.url);
await writeFile(out, JSON.stringify({ shapes, words }));
console.log(`${Object.keys(shapes).length} letters, ${NAMES.length} names`);
