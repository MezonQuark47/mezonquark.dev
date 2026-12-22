import { type Contract, contracts } from './data/facts.ts';

type Answer = { block: string; note: string };

async function ask<T>(url: string, method: string, params: unknown, signal: AbortSignal): Promise<T> {
  const r = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
    signal,
  });
  const { result, error } = (await r.json()) as { result: T; error?: { message: string } };
  if (error) throw new Error(error.message);
  return result;
}

const count = (n: number) => n.toLocaleString('en-US');
const size = (bytes: number) => `${(bytes / 1024).toFixed(1)} KB of code`;

/** Asks the network itself whether the contract is there. */
async function probe(c: Contract, signal: AbortSignal): Promise<Answer> {
  const url = c.rpc!;
  if (c.probe === 'evm') {
    const [code, block] = await Promise.all([
      ask<string>(url, 'eth_getCode', [c.address, 'latest'], signal),
      ask<string>(url, 'eth_blockNumber', [], signal),
    ]);
    if (code.length < 4) throw new Error('no code');
    return { block: count(Number.parseInt(block, 16)), note: size((code.length - 2) / 2) };
  }
  if (c.probe === 'starknet') {
    const [hash, block] = await Promise.all([
      ask<string>(url, 'starknet_getClassHashAt', ['latest', c.address], signal),
      ask<number>(url, 'starknet_blockNumber', [], signal),
    ]);
    return { block: count(block), note: `class ${hash.slice(0, 8)}` };
  }
  const info = await ask<{ context: { slot: number }; value: { executable: boolean } | null }>(
    url,
    'getAccountInfo',
    [c.address, { encoding: 'base64', dataSlice: { offset: 0, length: 0 } }],
    signal,
  );
  if (!info.value?.executable) throw new Error('no program');
  return { block: count(info.context.slot), note: 'executable program' };
}

export function ledger(list: HTMLElement) {
  const rows = contracts.map((c) => {
    const li = document.createElement('li');
    const a = document.createElement('a');
    a.href = c.explorer;
    a.target = '_blank';
    a.rel = 'noopener';
    const short = c.address.length > 24 ? `${c.address.slice(0, 8)}…${c.address.slice(-6)}` : c.address;
    for (const [cls, text] of [
      ['name', c.name],
      ['net', c.network],
      ['addr', short],
      ['state', c.probe === 'none' ? 'See the explorer' : 'Asking'],
    ] as const) {
      const span = document.createElement('span');
      span.className = cls;
      span.textContent = text;
      a.append(span);
    }
    li.append(a);
    list.append(li);
    return { c, li, state: a.lastElementChild as HTMLElement };
  });

  let asked = 0;
  return async function check() {
    if (Date.now() - asked < 20_000) return;
    asked = Date.now();
    await Promise.all(
      rows
        .filter((r) => r.c.probe !== 'none')
        .map(async ({ c, li, state }, i) => {
          await new Promise((r) => setTimeout(r, 180 * i));
          try {
            const { block, note } = await probe(c, AbortSignal.timeout(9000));
            state.textContent = `Live at block ${block}`;
            state.title = note;
            li.className = 'live';
          } catch {
            if (li.className !== 'live') state.textContent = 'No answer, see the explorer';
          }
        }),
    );
  };
}
