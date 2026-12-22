// Cuts the fonts down to the characters this page can show.
//   node scripts/fonts.ts

import { readFile, writeFile } from 'node:fs/promises';
import subset from 'subset-font';

const ascii = Array.from({ length: 95 }, (_, i) => String.fromCharCode(32 + i)).join('');
const text = ascii + '’‘“”…·×−°§→';
const files: [from: string, to: string, axes?: Record<string, { min: number; max: number }>][] = [
  ['@fontsource-variable/mona-sans/files/mona-sans-latin-standard-normal.woff2', 'mona-sans.woff2', { wght: { min: 400, max: 800 }, wdth: { min: 75, max: 125 } }],
  ['@fontsource/monaspace-neon/files/monaspace-neon-latin-400-normal.woff2', 'monaspace-neon.woff2'],
  ['@fontsource/monaspace-radon/files/monaspace-radon-latin-400-normal.woff2', 'monaspace-radon.woff2'],
];

for (const [from, to, variationAxes] of files) {
  const whole = await readFile(new URL(`../node_modules/${from}`, import.meta.url));
  const cut = await subset(whole, text, { targetFormat: 'woff2', variationAxes });
  await writeFile(new URL(`../src/fonts/${to}`, import.meta.url), cut);
  console.log(`${to}: ${(whole.length / 1024).toFixed(0)} KB to ${(cut.length / 1024).toFixed(0)} KB`);
}
