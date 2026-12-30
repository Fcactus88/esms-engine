# esms-engine

Football match simulation engine in TypeScript, based on ESMS+ 3.40, itself derived from [ESMS](https://github.com/eliben/esms) (Electronic Soccer Management Simulator) by Eli Bendersky. Given two teams and their lineups, it plays the match and returns the commentary, the statistics and what changes for each player.

Given the same data files and the same seed, it plays the same match as the original `ESMS.exe`, down to the last line of commentary. On top of that it has optional additions (wings, set pieces, dribbling, heading, age, individual instructions, crowding, referees, pressing, a pause at half-time, training), off by default. It knows nothing about web pages, users or databases.

## Versions

| | 1.0.0 | 2.0.0, in development |
|---|---|---|
| Where | branch `main`, tag `v1.0.0` | branch `v2` |
| What it is | A faithful port of ESMS+ 3.40 | The same match, plus optional additions |
| Same match as `ESMS.exe` with the same data and seed | Yes | Yes, with the additions off (the default) |
| Tactics, conditional orders, cards, injuries, fitness, abilities, extra time and penalties | Yes | Yes |
| Commentary and summary in English and Spanish | Yes | Yes |
| Skills | tackling, passing, shooting, goalkeeping | also dribbling, set pieces and heading |
| Positions | `GK DF DM MF AM FW` | also with side (`LB`, `CM`, `RW`...) |
| Wings, set pieces, dribbling, heading, age, crowding, pressing, referees | No | Optional |
| Individual instructions and man marking | No | Optional |
| Pause at half-time to make changes | No | Optional |
| Weekly training | No | Optional |
| How much each addition matters | – | Levels from 1 to 5 |
| Scale of the skills | 20 | 20 or 100 |
| Installs as a dependency | No: clone it | Yes: it builds plain JavaScript |
| Main entry free of Node modules, for servers without a disk | No | Yes |

Version 2 can also play as version 1, with the classic mode. It is still in development, so names and numbers of the additions may still change. [CHANGELOG.md](CHANGELOG.md) has the details and how to move from one to the other.

## Documentation

| Document | Contents |
|---|---|
| [docs/match.md](docs/match.md) | How a match is played, minute by minute, with the formulas. Both versions |
| [docs/files.md](docs/files.md) | Rosters, lineups, orders, tactics, phrases and every setting that is used. Both versions |
| [docs/additions.md](docs/additions.md) | What version 2 adds: what each addition does, its data, its level and its measured effect |
| [docs/development.md](docs/development.md) | How the code is organised, what must not break and how to add something |
| [CONTRIBUTING.md](CONTRIBUTING.md) | How to send a change, and what it must respect |

## Quick start

Requires Node 24 or later. No dependencies.

```
npm run match -- 1003             # a match between the two sample teams, summarized
npm run match -- 1003 --full      # the whole commentary
npm run match -- 1003 --lang=es   # in Spanish
npm run match -- 1003 --extended  # with everything that ESMS+ does not have
```

## Use as a library

```
npm install github:ulileiva/esms-engine#v2
```

This installs the latest of version 2 and notes the exact commit in `package-lock.json`. To get later changes, run the same command again.

Installing it builds `dist/`, in plain JavaScript, because Node does not run TypeScript inside `node_modules`. After changing `src/`, run `npm run build`.

```ts
import { readFileSync } from 'node:fs';
import { DATA_DIR } from 'esms-engine/data-dir';
import { parseConfig, parseLineup, parsePhrases, parseRoster, parseTactics, playMatch, summarize, updateRoster } from 'esms-engine';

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

### The other functions

| Function | What for |
|---|---|
| `validateLineup(lineup, roster, config)` | Problems that prevent playing. Call it before `playMatch` |
| `replaceUnavailable` | Covers those injured or suspended |
| `writeRoster`, `writeLineup`, `writeOrder` | The opposite of reading: back to the text of the files |
| `parsePosition`, `writePosition`, `roleOf`, `ROLES` | From `LB` to line, side and instruction, and back |
| `dribblingOf`, `setPiecesOf`, `headingOf` | Those skills, also for players whose roster does not have them |
| `num(config, key)` | A value of the configuration, as a number |
| `trainRoster`, `playFirstHalf`, `validateHalfTime`, `scaleRoster` | Version 2: see [docs/additions.md](docs/additions.md) |

The types of what goes in and out (`MatchInput`, `MatchResult`, `TeamInput`, `MatchEvent`, `PlayerStats`...) are exported too, with their comments.

## Additions in version 2

Each one has a switch in `league.dat`, all 0 by default:

`Zones` (wings) · `Set_Pieces` · `Dribbling` · `Heading` · `Pressing` · `Age` · `Instructions` (and man marking) · `Crowding` · `Referees` · `Training` · `Half_Time`

```ts
withMode(config, 'classic');       // ESMS+ as it was, like version 1.0.0
withMode(config, 'extended');      // everything, at its usual strength
extend(config, ['Zones', 'Age']);  // only some
modeOf(config);                    // 'classic', 'extended' or 'custom'
```

There is a single engine, not one per version: the additions sit on top of the original match, so a match in classic mode is the one 1.0.0 plays. More in [docs/additions.md](docs/additions.md).

## Commands

```
npm test                                    # tests
npm run lab                                 # measures what each decision is worth (docs/development.md)
npm run compare                             # compares with matches played by ESMS.exe (see below)
npm run match -- 1003 abc xyz --teams=folder   # a match between your own teams
```

## Source files

| File | Contents |
|---|---|
| `src/match.ts` | The match: chances, goals, fouls, cards, injuries, orders, commentary |
| `src/updater.ts` | Applies a match to a roster: abilities, skills, fitness, injuries, suspensions. Weekly training |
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
| `data/teams/` | Two sample teams with invented players. They use the new data, so `ESMS.exe` cannot read them |

The engine picks phrases with the same random numbers that decide the match, so the seed only repeats a match with the same phrase file. The English and Spanish files have the same number of phrases per event: a seed gives the same match in both.

## Fidelity to the original

The port was checked against thousands of matches played by `ESMS.exe` 3.40, using its own data files. Twenty of them are the reference tests. They are not in the repository, and neither are the original phrases, because their licence is unclear; without them, those tests are skipped. A few bugs that made the original crash or stop are avoided, and `result.warnings` tells when.

## Licence

GPL v2 or later, like the ESMS+ source code it derives from. See `LICENSE`.

`league.dat` and `tactics.dat` keep the values distributed with ESMS+ 3.40, plus the switches of this project. The phrases and the sample teams are original to this project.
