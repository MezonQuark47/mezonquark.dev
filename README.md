# mezonquark.dev

My portfolio, at [mezonquark.dev](https://mezonquark.dev).

![The first screen: a hardware wallet in front of a wall of light that says Web3 full-stack developer](public/card.jpg)

The whole page is one real time 3D scene. A hardware wallet stands in front of a light wall, and scrolling takes it
apart. Every layer inside it is a part of my work: interface, backend, smart contracts, cryptography and networks. Then
it closes again, the dial clicks through my seven products, and the back plate carries the addresses of their
contracts. While you read them, your browser asks each network if the contract is really there.

There are no 3D files in this repository. The device, the circuit board, the chips and the antenna are modelled in
TypeScript, and the only pictures are screen recordings of the products.

## Run it

```sh
npm install
npm run dev       # http://localhost:4747
npm run build     # type check, then a static site in dist
npm run preview   # serves dist on http://localhost:4748
```

## Where things are

| Path | What it holds |
| --- | --- |
| `index.html` | every word on the page |
| `src/director.ts` | the scroll timeline: how long each scene is and what the camera does |
| `src/main.ts` | scrolling, pointer, menu and the loop that draws the scene |
| `src/frames.ts` | text that arrives and leaves with the scroll |
| `src/chain.ts` | the live contract check |
| `src/finishes.ts` | the three finishes, one palette each for the page, the metal and the light |
| `src/data/facts.ts` | products, networks and contract addresses |
| `src/scene/` | the device, its materials, the light wall, the floor, the display and the picture effects |
| `public/films/`, `public/screens/` | recordings of the products and their first frames |

## Add a product

1. Add it to `products` and, if it has a contract, to `contracts` in `src/data/facts.ts`.
2. Add an `<article>` with the same id to the products section in `index.html`.
3. Put a silent 1280 by 800 recording in `public/films/<id>.mp4` and its first frame in `public/screens/<id>.webp`.
4. The dial, the light wall and the length of the scroll follow the list. Only the hidden heading "7 products" and the
   description in `index.html` are written by hand.

## Browsers

It needs WebGL 2. Without it the same page is shown as a plain document. If the graphics card is slow, the picture gets
smaller step by step until it runs smoothly. Visitors who ask for less motion get still pictures and no camera sway.

## Built with

[three.js](https://threejs.org), [GSAP](https://gsap.com), [Lenis](https://lenis.dev),
[Vite](https://vite.dev) and TypeScript. The typefaces are Instrument Sans and Geist Mono, both under the SIL Open Font
License.
