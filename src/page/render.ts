import excerpts from '../data/excerpts.json' with { type: 'json' };
import { links, work, type Work } from '../data/work.ts';
import { signature } from '../ui/signature.ts';
import { escape, highlight } from './code.ts';

const outside = (href: string, text: string) => `<a href="${href}" target="_blank" rel="noopener">${text}</a>`;

/** `field.ts` is this page's own source, read when it is built. */
export function renderParts(field: string) {
  return { mark: mark(), pieces: pieces(), string: string(), work: work.map(section).join('\n'), own: own(field) };
}

function mark() {
  const at = signature(420).map(([x, y]) => `${(x + 40).toFixed(1)} ${(245 - y).toFixed(1)}`);
  return `<svg viewBox="-8 0 680 255" aria-hidden="true"><path d="M${at.join('L')}"/></svg>`;
}

const pieces = () =>
  work.map((w) => `<li><a href="#${w.id}"><b>${w.name}</b> <span>${w.brief}</span></a></li>`).join('\n') +
  `\n<li><a href="#hello"><b>The next one</b> <span>could be yours</span></a></li>`;

function string() {
  const stops = [{ id: 'top', name: 'MezonQuark' }, ...work, { id: 'tracks', name: 'Tracks' }, { id: 'hello', name: 'burak' }];
  return stops.map((s) => `<li><a href="#${s.id}"><span>${s.name}</span></a></li>`).join('');
}

function excerpt(href: string, label: string, code: string) {
  return `<figure>
          <pre><code>${highlight(code)}</code></pre>
          <figcaption>${outside(href, label)}</figcaption>
        </figure>`;
}

function section(w: Work) {
  const e = (excerpts as Record<string, { href: string; file: string; line: number; code: string }>)[w.id]!;
  const out = [w.site && outside(`https://${w.site}`, w.site), outside(`${links.github}/${w.repo}`, 'Source'), w.proof && outside(w.proof.href, w.proof.text)];
  return `<section id="${w.id}" class="world ${w.side}" data-tone="${w.tone}" style="--page:${w.page};--accent:${w.accent}">
      <div class="stage">
        <h2 class="name">${w.name}</h2>
        <div class="part says">
          <p class="lead">${w.about}</p>
          <p class="made">${w.made}</p>
          <p class="links">${out.filter(Boolean).join(' ')}</p>
          <p class="play"><span class="ask">${w.ask}</span> <span class="read"></span></p>
        </div>
        <div class="part hard">
          <h3>The hard part</h3>
          <p>${escape(w.hard)}</p>
          ${excerpt(e.href, `${e.file}, line ${e.line}`, e.code)}
        </div>
      </div>
    </section>`;
}

function own(field: string) {
  const lines = field.split(/\r?\n/);
  const first = lines.findIndex((l) => l.includes('float stiff = uStiff'));
  const last = lines.findIndex((l) => l.includes('oPlace = vec4(place.xyz + speed'));
  const cut = lines.slice(first, last + 1).map((l) => l.slice(2));
  return excerpt(`${links.github}/mezonquark.dev/blob/main/src/gl/field.ts#L${first + 1}-L${last + 1}`, `field.ts, line ${first + 1}`, cut.join('\n'));
}
