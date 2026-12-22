/** One finish colours the page, the metal and the light together. */
export interface Finish {
  id: string;
  name: string;
  /** page */
  ground: string;
  ink: string;
  soft: string;
  line: string;
  accent: string;
  onAccent: string;
  /** scene, linear values are taken from these */
  skyLow: string;
  skyHigh: string;
  halo: string;
  shell: string;
  frame: string;
  edge: string;
  gold: string;
  board: string;
  /** ZK, FHE and MPC */
  dies: [string, string, string];
  warm: string;
  cool: string;
}

export const finishes: Finish[] = [
  {
    id: 'graphite',
    name: 'Graphite',
    ground: '#0a0d12',
    ink: '#f1ebe1',
    soft: '#a2aab3',
    line: 'rgba(241, 235, 225, 0.16)',
    accent: '#edbf87',
    onAccent: '#1b1209',
    skyLow: '#05070a',
    skyHigh: '#121a23',
    halo: '#2b3b4c',
    shell: '#a09c98',
    frame: '#5b5f66',
    edge: '#e9e4dc',
    gold: '#f2c07c',
    board: '#07090c',
    dies: ['#6586b0', '#a87b4b', '#959088'],
    warm: '#ffe3bd',
    cool: '#c9ddf5',
  },
  {
    id: 'emerald',
    name: 'Emerald',
    ground: '#04110d',
    ink: '#f0eee1',
    soft: '#9db3a8',
    line: 'rgba(240, 238, 225, 0.16)',
    accent: '#ecc883',
    onAccent: '#13180b',
    skyLow: '#020806',
    skyHigh: '#0a231b',
    halo: '#1b4d3c',
    shell: '#2f6d58',
    frame: '#1b4236',
    edge: '#f0cd8d',
    gold: '#f2c67c',
    board: '#03100b',
    dies: ['#3f9a7c', '#ad8344', '#879689'],
    warm: '#ffe6bd',
    cool: '#cdeedd',
  },
  {
    id: 'oxblood',
    name: 'Oxblood',
    ground: '#130609',
    ink: '#f7e9e1',
    soft: '#bfa3a0',
    line: 'rgba(247, 233, 225, 0.16)',
    accent: '#f3b795',
    onAccent: '#200a08',
    skyLow: '#0a0204',
    skyHigh: '#2b0b13',
    halo: '#6a1c2a',
    shell: '#8a2f3a',
    frame: '#54161f',
    edge: '#f4c3a4',
    gold: '#f4b98d',
    board: '#120507',
    dies: ['#ab4353', '#b3784f', '#9a8381'],
    warm: '#ffdcc4',
    cool: '#f3d3d6',
  },
];
