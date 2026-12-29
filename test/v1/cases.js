// Matches that fix how version 1.0.0 plays: with the additions off, every later version must play them the same.
// The files in this folder are those of 1.0.0 and must not change, nor fingerprints.txt.
//
// The fingerprints were written by the code of 1.0.0 itself: node test/v1/cases.js <folder with v1.0.0>
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

export const COUNT = 400;
const read = file => readFileSync(join(import.meta.dirname, file), 'utf8');
const TACTICS = 'NACDELPT';
const ORDERS = [
  'SUB 10 16 FW IF MIN >= 60', 'SUB DF 13 DF IF MIN >= 70', 'SUB MF 14 MF IF INJURED MF', 'SUB 11 15 AM IF SCORE >= 1 MIN >= 55', 'TACTIC A IF SCORE <= -1 MIN >= 65',
  'TACTIC D IF SCORE >= 2', 'CHANGEPOS 7 AM IF MIN = 50', 'CHANGEPOS 9 MF IF RED MF', 'CHANGEAGG 18 IF SHOTS <= -3', 'CHANGEAGG 3 IF YELLOW DF', 'TACTIC C IF RED ODF', 'SUB 8 14 DM IF YELLOW 8',
];

/** Plays the match number i and returns its fingerprint. `prepare` may change the input, to check that it makes no difference. */
export function createPlayer(engine, prepare = input => input) {
  const base = engine.parseConfig(read('league.dat')), tactics = engine.parseTactics(read('tactics.dat')), phrases = engine.parsePhrases(read('phrases.en.dat'));
  return i => {
    // Every pair of tactics, and several levels of aggression, fitness, orders and rules.
    const team = (code, k) => {
      const sheet = ORDERS.filter((_, n) => (i * 7 + n * 5 + k * 3) % 4 === 0).join('\n');
      const roster = engine.parseRoster(read(`teams/${code}.txt`)), lineup = engine.parseLineup(`${read(`teams/${code}sht.txt`)}\n${i % 5 ? sheet : ''}`);
      lineup.tactic = TACTICS[(k ? i >> 3 : i) % 8];
      lineup.aggression = 1 + ((i * (k + 3)) % 20);
      roster.forEach((j, n) => { j.fit = 100 - ((i * 3 + n * 11 + k) % 5 === 0 ? 30 : (n + i) % 9); j.ag += (i % 4) * 12; });
      return { roster, lineup };
    };
    const config = { ...base, values: { ...base.values, ...(i % 11 === 0 && { Fitness: '0' }), ...(i % 13 === 0 && { Skill_Abs: '0' }) } };
    const input = prepare({ config, tactics, phrases, home: team('amb', 0), away: team('sto', 1), seed: 1000 + i * 7919, neutral: i % 3 === 0, extraTime: i % 2 === 0, date: new Date(2000, 0, 1) });
    const r = engine.playMatch(input);
    const updated = [input.home, input.away].map((t, k) => {
      const { roster, changes } = engine.updateRoster(t.roster, r.teams[k].players, input.config, i + k);
      // Only what 1.0.0 has.
      return [roster.map(j => [j.name, j.st, j.tk, j.ps, j.sh, j.kab, j.tab, j.pab, j.sab, j.gam, j.min, j.gls, j.ass, j.dp, j.inj, j.sus, j.fit]), changes];
    });
    return createHash('sha256').update(JSON.stringify([r.commentary, r.stt, r.events, r.shootout ?? null, r.manOfTheMatch, updated])).digest('hex').slice(0, 16);
  };
}

export const fingerprints = () => read('fingerprints.txt').split(/\r?\n/).filter(Boolean);

if (import.meta.main) {
  const folder = process.argv[2];
  if (!folder) throw new Error('Missing the folder with version 1.0.0');
  const { version } = JSON.parse(readFileSync(join(folder, 'package.json'), 'utf8'));
  if (version !== '1.0.0') throw new Error(`The fingerprints must come from version 1.0.0, not ${version}`);
  const play = createPlayer(await import(pathToFileURL(resolve(folder, 'src/index.ts')).href));
  writeFileSync(join(import.meta.dirname, 'fingerprints.txt'), Array.from({ length: COUNT }, (_, i) => play(i)).join('\n') + '\n');
}
