![Two quarks pulling a string of light tight above the word MezonQuark](public/card.jpg)

# mezonquark.dev

My portfolio, at **[mezonquark.dev](https://mezonquark.dev)**.

A meson is two quarks held together by a string. Pull them apart and the string breaks, and each end comes away with a new partner, which is why nobody has ever seen a quark on its own. On the first screen you can try it. The pieces are seven of my projects, and each one gets a machine of its own further down the page.

## How it works

The text is plain HTML, written when the page is built. Behind it is one WebGL 2 canvas. No library runs in the browser.

- **Threads.** 1,024 threads of 256 points draw everything. Each point is a small mass on a spring. Places and speeds live in float textures, and the graphics card moves all of them every frame: [`src/gl/field.ts`](src/gl/field.ts).
- **Scenes.** A scene is a GLSL function, `thread(id, s, place, ink)`, that says where every point would like to be. When you scroll on, the function changes and the same threads find their own way there: [`src/scenes`](src/scenes).
- **Print.** Threads only leave energy behind. It is developed as light on a dark page and as ink on a pale one, with reflections and glow: [`src/gl/develop.ts`](src/gl/develop.ts).
- **Names.** The big names are outlines of Mona Sans. Every letter has its own width, and the threads in front of it light it: [`src/ui/lettering.ts`](src/ui/lettering.ts).
- **Signature.** One pen stroke, set with Hobby's splines, the ones METAFONT uses: [`src/ui/signature.ts`](src/ui/signature.ts).

If frames arrive late, the resolution goes down first and the number of threads after that. Reduced motion is respected, and without WebGL 2 the page is a plain document.

## What is real

- The code on the page comes out of the projects' own repositories, at fixed commits.
- Every line in Tracks is one of my commits. Point at it to read it, click to open it.
- The scenes follow the programs they stand for. Hushcurve uses the numbers of its contract, Veiling finds its price the way the circuit does (six rounds here, thirty-two there), and Orvane shuts its gate with the same rule and the same words.

## Run it

Needs Node 22.18 or later.

```
npm install
npm run dev      # http://localhost:4747
npm run build    # checks the types and writes dist/
```

The scripts refresh what the page is built from. Their results are committed, so a build never needs them.

```
node scripts/tracks.ts     # commits, through the GitHub CLI
node scripts/excerpts.ts   # pieces of code
node scripts/letters.ts    # outlines of the big names
node scripts/fonts.ts      # smaller fonts
```

Mona Sans and Monaspace are by GitHub, under the SIL Open Font License. The licences are next to the fonts in [`src/fonts`](src/fonts).
