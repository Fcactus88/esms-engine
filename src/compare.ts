// Compares the engine with matches played by the original ESMS.exe.
// Usage: node src/compare.ts <folder with the matches>
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseLineup, parseConfig, parseRoster, parseTactics, num } from './data.ts';
import { parsePhrases } from './phrases.ts';
import { playMatch, type MatchResult } from './match.ts';

const COMMON = join(import.meta.dirname, '../data');
const read = (...r: string[]) => readFileSync(join(...r), 'latin1').replaceAll('\r\n', '\n');
const withoutDate = (s: string) => s.replace(/ \(\w{3} \w{3} [ \d]\d\)\n/, '\n').split('\n');
/** Bugs of the original that change the match. Quitting because of the formation or a malformed phrase only cuts it short. */
const ORIGINAL_BUG = /out of range|misread|without a goalkeeper/;

export type Comparison = {
  match: string;
  /** cut-short: the original did not finish, but matches up to there. original-bug: differs after a known bug of the original. */
  status: 'same' | 'cut-short' | 'original-bug' | 'DIFFERENT';
  detail: string; warnings: string[]; result: MatchResult;
};

export function compare(dir: string, match: string): Comparison {
  const [homeCode, awayCode] = match.split('-'), config = parseConfig(read(dir, 'league.dat'));
  // language.dat, the original phrases, is next to the matches: it is not part of the engine.
  const dataFile = (f: string) => read([dir, join(dir, '..'), COMMON].find(d => existsSync(join(d, f))) ?? COMMON, f);
  const team = (e: string) => {
    // If the roster was updated after the match, the previous one is in <team>.antes
    const before = existsSync(join(dir, `${e}.antes`)) ? `${e}.antes` : `${e}.txt`;
    return { roster: parseRoster(read(dir, before)), lineup: parseLineup(read(dir, `${e}sht.txt`), num(config, 'Bench_Size', 5)) };
  };
  const r = playMatch({
    config, tactics: parseTactics(dataFile('tactics.dat')), phrases: parsePhrases(dataFile('language.dat')), home: team(homeCode), away: team(awayCode),
    seed: Number(read(dir, 'rnd.txt')), neutral: num(config, 'Home_Bonus') === 0, extraTime: num(config, 'Extra_Time') === 2,
  });
  const readIf = (f: string) => (existsSync(join(dir, f)) ? read(dir, f) : '');
  const commentary = readIf(`${homeCode}_${awayCode}.txt`), stt = readIf(`${homeCode}_${awayCode}.stt`), finished = commentary.endsWith('V3.40');
  // If it did not finish, the last line may be incomplete.
  const x = withoutDate(commentary).slice(0, finished ? undefined : -1), y = withoutDate(r.commentary), i = x.findIndex((l, k) => l !== y[k]);
  let detail = '';
  if (i >= 0) for (let k = Math.max(0, i - 2); k < i + 3; k++) detail += `   ${k + 1} orig: ${x[k]}\n   ${k + 1} port: ${y[k]}\n`;
  else if (finished && stt !== r.stt) {
    const m = r.stt.split('\n');
    stt.split('\n').forEach((l, k) => { if (l !== m[k]) detail += `   stt orig: ${l}\n   stt port: ${m[k]}\n`; });
    detail ||= '   stt lengths differ\n';
  } else if (finished && x.length !== y.length) detail = '   commentary lengths differ\n';
  const status = detail ? (r.warnings.some(a => ORIGINAL_BUG.test(a)) ? 'original-bug' : 'DIFFERENT') : finished ? 'same' : r.warnings.length ? 'cut-short' : 'DIFFERENT';
  return { match, status, detail, warnings: r.warnings, result: r };
}

if (import.meta.main) {
  const root = process.argv[2];
  if (!root) throw new Error('Missing the folder with the matches');
  const counts: Record<string, number> = {};
  for (const d of readdirSync(root).sort()) {
    if (!existsSync(join(root, d, 'rnd.txt'))) continue;
    const c = compare(join(root, d), d);
    counts[c.status] = (counts[c.status] ?? 0) + 1;
    if (c.status === 'DIFFERENT') console.log(`${d}: ${c.status}\n${c.detail}`, c.warnings.slice(0, 3));
  }
  console.log(counts);
  if (counts.DIFFERENT) process.exitCode = 1;
}
