// Copies the pieces of code shown on the page out of the repositories they live
// in, at a fixed commit, so the page and the source can never disagree.
//   node scripts/excerpts.ts

import { writeFile } from 'node:fs/promises';

const OWNER = 'MezonQuark47';
const PIECES = {
  hushcurve: { repo: 'hushcurve', at: '0e71886fb8b2639c57cbbf44c956c3f32bce8138', path: 'contracts/src/launchpad.cairo', from: '/// Funds sent here before a call', to: "assert(balance >= needed, 'POOL_FUNDS_MISSING');", more: 1 },
  ciphervale: { repo: 'CipherVale', at: '370aedd41c4609911052bcc7b0017000a2b22982', path: 'contracts/contracts/Ciphervale.sol', from: 'ebool hit = FHE.eq(target, s);', to: 'sawShade = FHE.or(sawShade, FHE.and(hit' },
  veiling: { repo: 'Veiling', at: '04895ade9122315b81fc9de88f1850a412b4f0f8', path: 'encrypted-ixs/src/lib.rs', from: 'for step in 0..PRICE_BITS {', to: 'rising_weight = rising_weight + if r', more: 1 },
  patinaa: { repo: 'patinaa', at: '455d0bee712d126082ca0e48dbfffdcb88040927', path: 'programs/market/src/patina_market.c', from: '/* The buyer signs for an exact price and currency', to: 'PATINA_ERR_SELF_TRADE );' },
  ballast: { repo: 'ballast', at: 'ba8a3da340bc542fd87c6f8e8f9758b116b6a96d', path: 'contracts/src/Treasury.sol', from: '_checkText(reason);', to: '_deciding = false;' },
  maybee: { repo: 'maybee', at: '080879db8eec4d47fc7e45e9c246de955b4d5022', path: 'programs/maybee/src/rules.rs', from: 'require!(is_allowed(p.allowed_categories, market.category)', to: 'require!(amount >= 1, MaybeeError::AmountTooSmall);' },
  orvane: { repo: 'Orvane', at: '082203e5007b0d40cc2250b73011fec0b76d3002', path: 'shared/quote.ts', from: 'export function guardFreshQuote', to: 'return { ok: true }', more: 1 },
} as { [id: string]: { repo: string; at: string; path: string; from: string; to: string; more?: number } };

const out: Record<string, { href: string; file: string; line: number; code: string }> = {};
for (const [id, { repo, at, path, from, to, more = 0 }] of Object.entries(PIECES)) {
  const reply = await fetch(`https://raw.githubusercontent.com/${OWNER}/${repo}/${at}/${path}`);
  if (!reply.ok) throw new Error(`${path}: ${reply.status}`);
  const lines = (await reply.text()).split(/\r?\n/);
  const first = lines.findIndex((l) => l.includes(from));
  const last = lines.findIndex((l, i) => i >= first && l.includes(to)) + more;
  if (first < 0 || last < first) throw new Error(`${id}: the lines have moved`);
  const cut = lines.slice(first, last + 1);
  const indent = Math.min(...cut.filter((l) => l.trim()).map((l) => l.search(/\S/)));
  out[id] = {
    href: `https://github.com/${OWNER}/${repo}/blob/${at.slice(0, 10)}/${path}#L${first + 1}-L${last + 1}`,
    file: path.split('/').at(-1)!,
    line: first + 1,
    code: cut.map((l) => l.slice(indent)).join('\n'),
  };
  console.log(`${id}: ${out[id].file}, lines ${first + 1} to ${last + 1}`);
}
await writeFile(new URL('../src/data/excerpts.json', import.meta.url), JSON.stringify(out, null, 2) + '\n');
