import type { Name } from '../ui/lettering.ts';

export type Tone = 'light' | 'dark';

export interface World {
  id: string;
  name: Name;
  /** what the text is printed in */
  tone: Tone;
  /** which side the text stands on */
  side: 'left' | 'right';
  /** page colour where the threads cannot be drawn */
  page: string;
  accent: string;
}

export interface Work extends World {
  /** the two ends of its string, on the first screen */
  colors: [string, string];
  home: [number, number];
  lean: number;
  brief: string;
  about: string;
  made: string;
  site?: string;
  repo: string;
  ask: string;
  hard: string;
  proof?: { text: string; href: string };
}

export const work: Work[] = [
  {
    id: 'hushcurve',
    name: 'Hushcurve',
    tone: 'dark',
    side: 'left',
    page: '#efe9da',
    accent: '#8a6a00',
    colors: ['#ffd23c', '#5f7bff'],
    home: [-0.7, 0.02],
    lean: 0.3,
    brief: 'hidden traders on Starknet',
    about: 'Token launches on Starknet where the trades are public and the traders are not.',
    made: 'Cairo, on Starknet Sepolia',
    site: 'hushcurve.xyz',
    repo: 'hushcurve',
    ask: 'Click the curve to buy.',
    hard: 'A private buyer pays through a shared pool, so the contract cannot ask who sent the money. It counts what it holds instead. Whatever it has not written down yet must be the payment.',
  },
  {
    id: 'ciphervale',
    name: 'Ciphervale',
    tone: 'light',
    side: 'right',
    page: '#0b1424',
    accent: '#ffb765',
    colors: ['#ff9a2e', '#3f8cff'],
    home: [-0.36, -0.12],
    lean: 1.2,
    brief: 'hidden roles on Ethereum',
    about: 'A village game of hidden roles. Nobody knows who the killers are, and that includes me.',
    made: 'Solidity and FHE, on Ethereum Sepolia',
    site: 'ciphervale.vercel.app',
    repo: 'CipherVale',
    ask: 'Click a lantern to vote it out.',
    hard: 'If only the killers sent a transaction at night, the chain would give them away. So everyone sends the same one, and the contract does the same encrypted work for all of them without learning whose choice counted.',
  },
  {
    id: 'veiling',
    name: 'Veiling',
    tone: 'light',
    side: 'left',
    page: '#0b0c1c',
    accent: '#ffcf9e',
    colors: ['#8a7bff', '#ffd9a0'],
    home: [-0.04, 0.3],
    lean: 2.0,
    brief: 'sealed auctions on Solana',
    about: 'Sealed bid auctions on Solana. The bids stay encrypted and every winner pays the same price.',
    made: 'Rust and MPC, on Solana devnet',
    repo: 'Veiling',
    ask: 'Click the veil to find the price.',
    hard: 'How do you find a price without opening a bid? One bit at a time, from the top. Each round checks whether the bids would still take everything at a higher price. After thirty-two rounds the price is the only thing that comes out.',
  },
  {
    id: 'patinaa',
    name: 'Patinaa',
    tone: 'light',
    side: 'right',
    page: '#06302b',
    accent: '#ffb48a',
    colors: ['#ff6a3c', '#1fd6a8'],
    home: [0.2, -0.1],
    lean: 0.8,
    brief: 'an NFT market in C on Thru',
    about: 'An NFT market on Thru. Listings, offers, auctions and drops, all settled by one program in C.',
    made: 'C, on Thru betanet',
    site: 'patinaa.xyz',
    repo: 'patinaa',
    ask: 'Click for a new plate.',
    hard: 'A seller can change the price while a purchase is already on its way. So the buyer signs for one exact price in one currency, and if either has changed the sale fails instead of charging something else.',
  },
  {
    id: 'ballast',
    name: 'Ballast',
    tone: 'light',
    side: 'left',
    page: '#062c3c',
    accent: '#ffc489',
    colors: ['#ffb648', '#1fa8c8'],
    home: [0.33, 0.6],
    lean: 1.6,
    brief: 'an AI treasurer on Pharos',
    about: 'An AI treasurer for company cash. It pays the bills, writes down why, and has no way to send the money anywhere else.',
    made: 'Solidity, on Pharos Atlantic',
    repo: 'ballast',
    ask: 'Push the boat over and let go.',
    hard: 'An agent that moves money has to explain itself. One call carries the reason and every move that follows from it. All of it lands on chain together, or none of it does.',
    proof: {
      text: 'Its first decision, on 22 December 2026',
      href: 'https://atlantic.pharosscan.xyz/tx/0xddcf132fb8122dee3ff66ef0e3b81fbd68726c54b446e4fa1a772c1dd4f2b0ea',
    },
  },
  {
    id: 'maybee',
    name: 'Maybee',
    tone: 'dark',
    side: 'right',
    page: '#ffdcb4',
    accent: '#a3390c',
    colors: ['#ffc21a', '#ff6fa0'],
    home: [0.5, 0.14],
    lean: 2.6,
    brief: 'probability for kids on Solana',
    about: 'A prediction game where kids learn probability. Points only, and parents set the rules on chain.',
    made: 'Rust and Anchor, on Solana devnet',
    site: 'maybeee.vercel.app',
    repo: 'maybee',
    ask: 'Move the bee and the odds move with it.',
    hard: 'Every limit a parent sets is checked by the program on chain. An app can be changed by a clever twelve-year-old. This cannot, so past bedtime the answer is no.',
  },
  {
    id: 'orvane',
    name: 'Orvane',
    tone: 'light',
    side: 'left',
    page: '#0a0a0d',
    accent: '#ff9c86',
    colors: ['#ff3f34', '#3f6bff'],
    home: [0.78, 0.48],
    lean: 0.1,
    brief: 'guarded swaps on Canton',
    about: 'Swap any Canton token from your own wallet, priced and checked before you sign.',
    made: 'TypeScript and Daml, on Canton DevNet',
    site: 'orvane.work',
    repo: 'Orvane',
    ask: 'Click to let somebody else trade first.',
    hard: 'A quote is old the moment you read it. Orvane works the price out again from the pools and asks once more right before the signature. If you would get less than you agreed to, nothing leaves the wallet.',
  },
];

export const links = {
  github: 'https://github.com/MezonQuark47',
  x: 'https://x.com/mezonquark47',
};
