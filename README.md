# esms-engine

Football match simulation engine in TypeScript, based on ESMS+ 3.40, itself derived from [ESMS](https://github.com/eliben/esms) (Electronic Soccer Management Simulator) by Eli Bendersky. Given two teams and their lineups, it plays the match and returns the commentary, the statistics and what changes for each player.

Given the same data files and the same seed, it plays the same match as the original `ESMS.exe`, down to the last line of commentary. It knows nothing about web pages, users or databases.

Version 2, with optional additions such as wings, set pieces and individual instructions, is in development in the [`v2`](https://github.com/ulileiva/esms-engine/tree/v2) branch.

How a match is played and the format of the files are explained in the [documentation](https://github.com/ulileiva/esms-engine/tree/v2/docs), which covers both versions.

Requires Node 24 or later. No dependencies.

```
npm run match -- 1003             # a match between the two sample teams, summarized
npm run match -- 1003 --full      # the whole commentary
npm run match -- 1003 --lang=es   # in Spanish
```

## Use as a library

```ts
import { readFileSync } from 'node:fs';
import { DATA_DIR, parseConfig, parseLineup, parsePhrases, parseRoster, parseTactics, playMatch, summarize, updateRoster } from 'esms-engine';

const read = (file: string) => readFileSync(`${DATA_DIR}/${file}`, 'utf8');
const config = parseConfig(read('league.dat'));
const team = (code: string) => ({ roster: parseRoster(read(`teams/${code}.txt`)), lineup: parseLineup(read(`teams/${code}sht.txt`)) });
const home = team('amb'), away = team('sto');

const result = playMatch({
  config, tactics: parseTactics(read('tactics.dat')), phrases: parsePhrases(read('phrases.en.dat')),
  home, away, seed: 1003, extraTime: false,
});
console.log(result.commentary);                       // full commentary
console.log(summarize(result).map(line => line.text)); // 10-15 sentences; pass `es` for Spanish
const { roster, changes } = updateRoster(home.roster, result.teams[0].players, config, 1);
```

## Commands

```
npm test                                    # tests
npm run compare                             # compares with matches played by ESMS.exe (see below)
npm run match -- 1003 abc xyz --teams=folder   # a match between your own teams
```

## Source files

| File | Contents |
|---|---|
| `src/match.ts` | The match: chances, goals, fouls, cards, injuries, orders, commentary |
| `src/updater.ts` | Applies a match to a roster: abilities, skills, fitness, injuries, suspensions |
| `src/data.ts` | Reads, writes and validates the game files |
| `src/summary.ts`, `src/locales/` | Short summary and messages, in English and Spanish |
| `src/replacements.ts` | Covers injured and suspended players. Not in the original |
| `src/ext.ts` | 80-bit arithmetic, needed to match the original |
| `src/random.ts`, `src/phrases.ts` | Random numbers and commentary phrases |

## Data files

| File | Contents |
|---|---|
| `data/league.dat` | Rules, ability points and team names |
| `data/tactics.dat` | How much each position contributes with each tactic, and the bonuses of one tactic against another |
| `data/phrases.en.dat`, `data/phrases.es.dat` | Commentary phrases, written for this project |
| `data/teams/` | Two sample teams with invented players |

The engine picks phrases with the same random numbers that decide the match, so the seed only repeats a match with the same phrase file. The English and Spanish files have the same number of phrases per event: a seed gives the same match in both.

## Fidelity to the original

The port was checked against thousands of matches played by `ESMS.exe` 3.40, using its own data files. Twenty of them are the reference tests. They are not in the repository, and neither are the original phrases, because their licence is unclear; without them, those tests are skipped. A few bugs that made the original crash or stop are avoided, and `result.warnings` tells when.

## Licence

GPL v2 or later, like the ESMS+ source code it derives from. See `LICENSE`.

`league.dat` and `tactics.dat` keep the values distributed with ESMS+ 3.40. The phrases and the sample teams are original to this project.
