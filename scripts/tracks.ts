// Reads the commits behind the work on this page, for the picture of tracks near
// its end. Needs the GitHub CLI, signed in.
//   node scripts/tracks.ts

import { execFileSync } from 'node:child_process';
import { writeFile } from 'node:fs/promises';

const OWNER = 'MezonQuark47';
const REPOS = [
  'metadata.json', 'test-function', 'mezonquark-tea', 'Ao.Arweave', 'mezonquark', 'CattieAI', 'FingerSnap',
  'fairlaunch-pad', 'FairQuest', 'shadow-tip', 'ghost-pay-web', 'Ghost-Pay',
  'Veiling', 'Orvane', 'CipherVale', 'maybee', 'patinaa', 'hushcurve', 'ballast',
];
// The scene draws three threads for each commit and has 1024 of them.
const ROOM = 330;

const history = `defaultBranchRef { target { ... on Commit { history(first: 100) { nodes {
  abbreviatedOid committedDate messageHeadline additions deletions
} } } } }`;
const query = `{ ${REPOS.map((name, i) => `r${i}: repository(owner: "${OWNER}", name: "${name}") { isPrivate ${history} }`).join('\n')} }`;
const reply = JSON.parse(execFileSync('gh', ['api', 'graphql', '-f', `query=${query}`], { encoding: 'utf8', maxBuffer: 1 << 26 }));

const commits = REPOS.flatMap((name, i) => {
  const repo = reply.data[`r${i}`];
  if (repo.isPrivate) throw new Error(`${name} is private`);
  return repo.defaultBranchRef.target.history.nodes.map((c: any) => [i, c.abbreviatedOid, c.committedDate.slice(0, 10), c.messageHeadline, c.additions, c.deletions, c.committedDate]);
}).sort((a, b) => a[6].localeCompare(b[6]));
if (commits.length > ROOM) throw new Error(`${commits.length} commits, room for ${ROOM}`);

const lines = commits.map((c) => JSON.stringify(c.slice(0, 6))).join(',\n');
await writeFile(new URL('../src/data/tracks.json', import.meta.url), `{"owner":"${OWNER}","repos":${JSON.stringify(REPOS)},"commits":[\n${lines}\n]}\n`);
console.log(`${commits.length} commits from ${REPOS.length} repositories, ${commits[0]![2]} to ${commits.at(-1)![2]}`);
