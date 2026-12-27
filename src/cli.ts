// Plays a match from the console.
// Usage: node src/cli.ts [seed] [home=amb] [away=sto] [--neutral] [--extra-time] [--full] [--series=N] [--teams=folder] [--lang=en|es] [--extended]
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { updateRoster } from './updater.ts';
import { extend, parseLineup, parseConfig, parseRoster, parseTactics, validateLineup } from './data.ts';
import { en } from './locales/en.ts';
import { es } from './locales/es.ts';
import { parsePhrases } from './phrases.ts';
import { playMatch } from './match.ts';
import { summarize } from './summary.ts';

const op = process.argv.slice(2).filter(a => a.startsWith('--')), [seedArg, homeCode = 'amb', awayCode = 'sto'] = process.argv.slice(2).filter(a => !a.startsWith('--'));
const option = (k: string) => op.find(o => o.startsWith(`--${k}=`))?.split('=')[1];
const data = join(import.meta.dirname, '../data'), teams = option('teams') ?? join(data, 'teams');
const lang = option('lang') === 'es' ? 'es' : 'en', locale = { en, es }[lang];
const read = (...r: string[]) => readFileSync(join(...r), 'latin1');
const base = parseConfig(read(data, 'league.dat')), config = op.includes('--extended') ? extend(base) : base, tactics = parseTactics(read(data, 'tactics.dat')), phrases = parsePhrases(readFileSync(join(data, `phrases.${lang}.dat`), 'utf8'));
const eq = [homeCode, awayCode].map(e => ({ roster: parseRoster(read(teams, `${e}.txt`)), lineup: parseLineup(read(teams, `${e}sht.txt`)) }));
const seed = seedArg ? Number(seedArg) : Math.floor(Math.random() * 2 ** 31);

for (let i = 0; i < Number(option('series') ?? 1); i++) {
  const problems = eq.flatMap(e => validateLineup(e.lineup, e.roster, config, locale));
  if (problems.length) { console.log(`Match ${i + 1} cannot be played.\n- ${problems.join('\n- ')}`); process.exit(1); }
  const r = playMatch({ config, tactics, phrases, home: eq[0], away: eq[1], seed: seed + i, neutral: op.includes('--neutral'), extraTime: op.includes('--extra-time') });
  if (op.includes('--full')) console.log(r.commentary);
  else console.log(`Seed ${r.seed}\n${summarize(r, locale).map(f => `${f.minute ? `${f.minute}'`.padStart(4) : '   ·'} ${f.text}`).join('\n')}\n`);
  r.teams.forEach((e, k) => {
    const a = updateRoster(eq[k].roster, e.players, config, r.seed + k + 1);
    eq[k].roster = a.roster;
    for (const c of a.changes) console.log(`  ${e.name}: ${c.player}, ${c.type} ${c.detail}`);
  });
}
