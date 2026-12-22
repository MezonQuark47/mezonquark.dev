import commits from './data/tracks.json';
import { work, type Tone } from './data/work.ts';
import { Director, type Stand, type World } from './director.ts';
import { settle, smooth, type Vec3 } from './gl/math.ts';
import { Ballast } from './scenes/ballast.ts';
import { Ciphervale } from './scenes/ciphervale.ts';
import { Hushcurve } from './scenes/hushcurve.ts';
import { Maybee } from './scenes/maybee.ts';
import { Meson } from './scenes/meson.ts';
import { Orvane } from './scenes/orvane.ts';
import { Patinaa } from './scenes/patinaa.ts';
import type { Scene } from './scenes/scene.ts';
import { Signed } from './scenes/signed.ts';
import { Tracks, type Commit } from './scenes/tracks.ts';
import { Veiling } from './scenes/veiling.ts';
import { Lettering } from './ui/lettering.ts';
import { StringNav } from './ui/string-nav.ts';
import { Wordmark } from './ui/wordmark.ts';

const root = document.documentElement;
const find = <T extends HTMLElement = HTMLElement>(what: string, within: ParentNode = document) => within.querySelector<T>(what)!;
const count = (v: number) => Math.round(v).toLocaleString('en-US');

const TONES: Record<Tone, string> = { light: '#eef1ff', dark: '#17130c' };

/** Ink colours for the tracks, dark enough to read on the pale plate. */
const INKS: Record<string, string> = {
  Veiling: '#3a2fc4', Orvane: '#c21d12', CipherVale: '#b85c00', maybee: '#a87b00', patinaa: '#0b7d5e', hushcurve: '#1d1a12', ballast: '#0b6a86',
};

const nav = new StringNav(find('.string'));
const canvas = find<HTMLCanvasElement>('#field');
const fallFlat = () => {
  root.classList.replace('live', 'flat');
  // Whatever was placed by hand goes back into the document.
  for (const el of document.querySelectorAll('header, .stage, .hero .lead, .pieces li')) el.removeAttribute('style');
};
canvas.addEventListener('webglcontextlost', fallFlat);
const director = Director.open(canvas);
if (director) begin(director);
else fallFlat();

function begin(director: Director) {
  const gl = director.context;
  const hero = find('.hero');
  const tell = (id: string, html: string) => {
    find(`#${id} .read`).innerHTML = html;
  };

  // The first screen.
  const next = { colors: ['#ffffff', '#9fb0ff'] as [string, string], home: [0.8, -0.2] as [number, number], lean: 2.2 };
  const meson = new Meson(gl, [...work, next], {
    onBreak(where) {
      hero.classList.add('snapped');
      wordmark.jolt();
      director.jolt(where, 9);
    },
  });
  const title = new Lettering(gl, 'MezonQuark', 0.12);
  const wordmark = new Wordmark(title);
  const gauge = find('.gauge');
  const pieces = [...hero.querySelectorAll<HTMLElement>('.pieces li')];
  const opening = [...hero.querySelectorAll<HTMLElement>('.lead, .tale')];

  // Seven projects, each with its own machine.
  const hushcurve = new Hushcurve(gl);
  hushcurve.onTrade = ({ buy, tokens, quote, yours }) =>
    tell('hushcurve', `${yours ? 'That was you, and nobody can tell. ' : ''}<b class="bar" role="img" aria-label="Somebody"></b> ${buy ? 'bought' : 'sold'} ${count(tokens)} tokens for ${quote.toFixed(2)} STRK.`);

  const ciphervale = new Ciphervale(gl);
  ciphervale.onRound = (round) => {
    if (round.kind === 'open') tell('ciphervale', 'Every vote goes in sealed.');
    else if (round.kind === 'counting') tell('ciphervale', 'Counting them without opening them.');
    else tell('ciphervale', `Seat ${round.seat} is out, and was ${round.role}. How anybody voted stays sealed.`);
  };
  tell('ciphervale', 'Every vote goes in sealed.');

  const veiling = new Veiling(gl);
  veiling.onStep = (step) => {
    if (step.kind === 'ready') tell('veiling', `${step.bids} sealed bids are waiting.`);
    else if (step.kind === 'ask') tell('veiling', `Would they still take everything at ${step.price}? ${step.covered ? 'Yes, so go higher.' : 'No, so go lower.'}`);
    else tell('veiling', `Every winner pays ${step.price}. ${step.winners} of ${step.bids} bids won, and none had to be opened to find that out.`);
  };
  tell('veiling', '32 sealed bids are waiting.');

  const patinaa = new Patinaa(gl);
  patinaa.onStrike = (plate) => tell('patinaa', `This is plate ${plate}. The same number always cuts the same plate.`);
  tell('patinaa', 'Same number, same plate, every time.');

  const ballast = new Ballast(gl);
  const maybee = new Maybee(gl);
  const orvane = new Orvane(gl);
  orvane.onGuard = ({ kind, now, floor }) =>
    tell('orvane', kind === 'open' ? `You would get ${now.toFixed(2)}, and never less than ${floor.toFixed(2)}.` : `The price moved: you would now get ${now.toFixed(2)} instead of at least ${floor.toFixed(2)}. Nothing was sent.`);

  const list = commits.commits as Commit[];
  const tint = (repo: string) => work.find((w) => w.repo === repo)?.colors ?? ['#40505c', '#40505c'];
  const tracks = new Tracks(gl, list, commits.repos.map((repo) => INKS[repo] ?? tint(repo)[0]));
  let picked: string | null = null;
  tracks.onPick = (i) => {
    const c = i === null ? null : list[i]!;
    picked = c && `https://github.com/${commits.owner}/${commits.repos[c[0]]}/commit/${c[1]}`;
    const day = c && new Date(`${c[2]}T12:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
    find('.picked').textContent = c ? `${commits.repos[c[0]]}, ${day}. ${c[3]}` : `${list.length} commits. Point at one.`;
  };
  tracks.onPick(null);
  tracks.press = () => {
    if (picked) open(picked, '_blank', 'noopener');
    return !!picked;
  };
  tracks.cursor = () => (picked ? 'pointer' : undefined);

  // Names for the bursts, each in the ink of its tracks.
  const names = find('.bursts');
  const bursts = work.map((w) => {
    const name = document.createElement('b');
    name.textContent = w.name;
    name.style.color = INKS[w.repo]!;
    names.append(name);
    return { name, at: tracks.sources[commits.repos.indexOf(w.repo)]! };
  });

  const signed = new Signed(gl);

  const world = (id: string, scene: Scene, lettering?: Lettering, stand?: World['stand']): World => {
    const section = document.getElementById(id)!;
    return { section, scene, lettering, stand: stand ?? (() => standOf(section)) };
  };
  const worlds = [
    world('top', meson, title, (page) => {
      const margin = find('.hero .lead').offsetLeft;
      return { x: page.width / 2, hang: 0.5, baseline: page.height * 0.925, size: Math.min((page.width - margin * 2) / 7.02, page.height * 0.36) };
    }),
    ...work.map((w, i) => world(w.id, [hushcurve, ciphervale, veiling, patinaa, ballast, maybee, orvane][i]!, new Lettering(gl, w.name))),
    world('tracks', tracks, new Lettering(gl, 'Tracks')),
    world('burak', signed),
  ];

  director.onPlace = (index) => (nav.current = index);

  const header = find('header');
  const boxes = [...document.querySelectorAll<HTMLElement>('[data-inside]')];
  const stats = find('.stats'), threads = find('.threads');
  const last = worlds.at(-1)!.section;
  let said = 0, heeled = false, shown = false, inside = 0;

  director.onFrame = (frames, dt) => {
    const { place, camera } = director;
    const [width, height] = [root.clientWidth, innerHeight];
    const here = Math.floor(place), local = frames[0]!.local;
    // A label stays with its threads while the rest of its page scrolls.
    const pin = (label: HTMLElement, at: Vec3, page: number, lower = 0) => {
      const [x, y] = camera.project(at);
      label.style.transform = `translate(${((x * 0.5 + 0.5) * width).toFixed(1)}px, ${((0.5 - y * 0.5 + lower) * height - director.stageTop(page)).toFixed(1)}px)`;
    };
    // The old text is gone before it can slide under the header.
    worlds.forEach(({ section }, i) => {
      const seen = i === here ? (1 - smooth(0.04, i ? 0.4 : 0.2, director.turn)).toFixed(2) : '1';
      if (section.dataset.seen === seen) return;
      section.dataset.seen = seen;
      find('.stage', section).style.opacity = seen;
    });
    // Whatever stays in place takes the colour of the page behind it.
    const edge = (1 - director.turn) * height, tones = [here, here + 1].map((i) => TONES[worlds[Math.min(i, worlds.length - 1)]!.section.dataset.tone as Tone]);
    header.style.color = tones[edge < 44 ? 1 : 0]!;
    nav.paint(tones[0]!, tones[1]!, edge);
    nav.step(dt);
    const parts = here === worlds.length - 1 ? ['hard', 'says'] : ['says', 'hard'];
    worlds[here]!.section.dataset.part = parts[local > 0.5 ? 1 : 0];
    if (worlds[here + 1]) worlds[here + 1]!.section.dataset.part = here + 1 === worlds.length - 1 ? 'hard' : 'says';
    inside = settle(inside, place > worlds.length - 1.3 && last.dataset.part === 'hard' ? 1 : 0, 7, dt);

    if (place < 1) {
      // These lines start right below the header, so they have to hurry.
      for (const p of opening) p.style.opacity = (1 - smooth(0, 0.1, director.turn)).toFixed(2);
      // Scrolled back up after the break: start again with one meson.
      if (meson.broken && meson.since > 3 && local < 0.01 && pulled) {
        pulled = false;
        meson.mend();
        hero.classList.remove('snapped');
      }
      if (local > 0.2) pulled = true;
      wordmark.step(dt, meson.tension, (t) => meson.swing(t));
      if (meson.broken) {
        pieces.forEach((li, i) => pin(li, meson.under(i), 0));
      } else {
        pin(gauge, meson.middle, 0, 0.115);
        const text = `${meson.separation.toFixed(2)} fm apart, ${meson.tension > 0.12 ? 'still ' : ''}16 tonnes of pull`;
        if (gauge.textContent !== text) gauge.textContent = text;
      }
    }

    if (Math.abs(place - 8) < 1) {
      names.style.opacity = smooth(7.75, 8, place).toFixed(2);
      for (const { name, at } of bursts) pin(name, [at[0], at[1] - 0.42, 0], 8);
    }

    said += dt;
    if (said < 0.12) return;
    said = 0;
    const heel = Math.abs((ballast.tilt[0] * 180) / Math.PI);
    if (heel > 25) heeled = true;
    if (Math.abs(place - 5) < 0.5) tell('ballast', heel > 12 ? `Leaning ${heel.toFixed(0)} degrees.` : heeled ? 'It came back. The weight is below the water.' : '');
    if (Math.abs(place - 6) < 0.5) {
      const right = Math.round(1000 * maybee.odds);
      tell('maybee', `Right is ${Math.round(maybee.odds * 100)}% likely at every fork, so 10 points on right would pay ${Math.floor((10 * 1010) / (right + 10))}.`);
    }
    if (place > worlds.length - 1.5) {
      threads.textContent = count(director.threads);
      stats.textContent = `${count(director.threads * 256)} points, ${Math.round(director.stats.fps)} times a second`;
    }
  };

  director.onDrawn = () => {
    if (!shown) root.classList.add('drawn');
    shown = true;
    if (inside < 0.01) return;
    for (const box of boxes) director.peek(box.dataset.inside as 'place' | 'speed', box.getBoundingClientRect(), inside);
  };

  let pulled = false;
  document.fonts.ready.then(() => director.measure());
  director.start(worlds);
  if (import.meta.env.DEV) {
    // Lets a test go somewhere and skip ahead without waiting for the screen.
    const run = (seconds: number) => {
      const from = performance.now();
      for (let i = 1; i <= seconds * 60; i++) director.draw(from + (i * 1000) / 60);
    };
    const go = (id: string, part = 0, seconds = 5) => {
      const s = document.getElementById(id)!;
      root.style.scrollBehavior = 'auto';
      scrollTo(0, s.offsetTop + 4 + part * (s.offsetHeight - innerHeight - 8));
      run(seconds);
    };
    Object.assign(window, { director, meson, worlds, run, go });
  }
}

/** On the left a name stands on the margin. On the right it is stretched to the column of text below it. */
function standOf(section: HTMLElement): Stand {
  const name = find('.name', section), size = parseFloat(getComputedStyle(name).fontSize);
  const stand = { x: name.offsetLeft, hang: 0, baseline: name.offsetTop + size * 0.98, size } as const;
  if (!section.classList.contains('right')) return stand;
  const { offsetLeft: x, offsetWidth: width } = find('.hard', section);
  return { ...stand, x, width };
}
