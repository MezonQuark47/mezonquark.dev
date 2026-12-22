// A small highlighter for the six languages on this page. It runs when the page
// is built, so visitors only get the result.

const WORDS = new Set(
  ('as assert bool break case catch const constructor continue contract default else emit enum event export external extends fn for from function if implements import in ' +
    'interface internal let loop match mod module mut new of private public pub ref return returns revert self static struct switch trait true false type uint256 ulong use ' +
    'using var view void where while uniform float vec2 vec3 vec4 uint8 euint8 ebool u128 u32 u256 u8 tn_pubkey_t').split(' '),
);

const TOKEN = /(\/\*[\s\S]*?\*\/|\/\/[^\n]*)|('(?:[^'\\\n]|\\.)*'|"(?:[^"\\\n]|\\.)*"|`(?:[^`\\]|\\.)*`)|\b(0x[\da-f]+|\d[\d_.]*(?:u\d+|UL)?)\b|([A-Za-z_][\w]*)/g;

export const escape = (text: string) => text.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

export function highlight(code: string) {
  let html = '', last = 0;
  for (const m of code.matchAll(TOKEN)) {
    const [all, comment, string, number, word] = m;
    html += escape(code.slice(last, m.index));
    last = m.index + all.length;
    const kind = comment ? 'c' : string ? 's' : number ? 'n' : word && WORDS.has(word) ? 'k' : '';
    // A comment over several lines is closed and opened again, so each line can wrap on its own.
    html += kind ? all.split('\n').map((line) => `<i class="${kind}">${escape(line)}</i>`).join('\n') : escape(all);
  }
  html += escape(code.slice(last));
  return html
    .split('\n')
    .map((line) => {
      const indent = /^(?:<i class="c">)?( *)/.exec(line)![1]!.length;
      return `<span style="--in:${indent}">${line.replace(/^((?:<i class="c">)?) +/, '$1') || ' '}</span>`;
    })
    .join('');
}
