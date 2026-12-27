# esms-engine

Football match simulation engine in TypeScript, based on ESMS+ 3.40, itself derived from [ESMS](https://github.com/eliben/esms) (Electronic Soccer Management Simulator) by Eli Bendersky. Given two teams and their lineups, it plays the match and returns the commentary, the statistics and what changes for each player.

Given the same data files and the same seed, it plays the same match as the original `ESMS.exe`, down to the last line of commentary. On top of that it has optional additions (wings, set pieces, dribbling, heading, age, individual instructions, crowding, referees, pressing, a pause at half-time, training), off by default. It knows nothing about web pages, users or databases.

Requires Node 24 or later. No dependencies.

```
npm run match -- 1003             # a match between the two sample teams, summarized
npm run match -- 1003 --full      # the whole commentary
npm run match -- 1003 --lang=es   # in Spanish
npm run match -- 1003 --extended  # with everything that ESMS+ does not have
```

## Use as a library

```
npm install github:ulileiva/esms-engine#v2.0.0-beta.1
```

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

## Beyond ESMS+

Each addition has a switch in `league.dat`, all 0 by default. With them off, a match is the same as in version 1.0.0 and in the original, even if the roster and the lineup have the new data. `extend(config)` turns them all on; `extend(config, ['Zones', 'Age'])`, only some.

| Switch | What it does |
|---|---|
| `Zones` | Each attack comes from the left, the centre or the right. Teams attack more where they are strong and the rival leaves room; the less cover there, the harder to stop. Always attacking from the same place is easier to read. Players out of their side give `Side_Factor` % (75) |
| `Set_Pieces` | Corners, free kicks and penalties use the set piece skill. The team chooses who takes them; otherwise, the best one on the pitch |
| `Dribbling` | In plays without a pass, the attacker may take on a defender: dribbling against tackling |
| `Heading` | Some passes are crosses, above all from the wings, and most corners are headed: the heading of the attacker against that of the marker |
| `Pressing` | An aggressive team cuts more plays, but tires more. Fouls, cards and injuries were already there |
| `Half_Time` | Allows a pause at half-time to change the tactic, the aggression, the players and their positions |
| `Age` | From 30 on, players tire more. In training, from 32 (35 for goalkeepers) skills fade |
| `Instructions` | `OFF` and `DEF` move a quarter of a player's work to the other end, `IN` and `OUT` move them inside or wide (these two need `Zones`). Also man marking |
| `Crowding` | From the third player in the middle of a line (defence, midfield or attack), each of them loses `Crowding_Loss` % (3) for every one beyond the second. Needs `Zones` |
| `Referees` | `playMatch({ referee: { name, strictness } })`: strictness from 1 to 20 changes how many fouls are given and, above all, how many cards. With 10, or without a referee, nothing changes |
| `Training` | `trainRoster(roster, { skill, minutes }, config)`, once a week: the team works on one skill, and those who are young and play learn more. `Training_Points` sets the pace |

How much each addition matters is set with a level from 1 (hardly at all) to 5 (a lot): `Side_Level`, `Crowding_Level`, `Set_Pieces_Level`, `Dribbling_Level`, `Heading_Level`, `Pressing_Level`, `Instructions_Level` (also marking), `Age_Level` and `Referees_Level`. With 3, or without the key, each has the strength described above. They can be in `league.dat` or be set by the application in `config.values`; `LEVELS` lists them.

`Skill_Scale` sets the scale of the skills: 20, as in ESMS+, or 100. With 100, skills go from 1 to 100 and every point counts, but the match is worked out in points of ESMS+, with decimals: 90 against 60 is the same match as 18 against 12. Players progress at the same pace, in smaller steps. `scaleRoster(roster, 20, 100)` converts a roster. The sample teams are on 20.

New data, all optional:

- **Roster:** five more columns at the end: `Sd` (sides where the player performs: `L`, `C`, `R` or several), `Dr` (dribbling), `Sp` (set pieces), `DAb` and `SpA` (their abilities). Two more, `Hd` (heading) and `HAb`, may follow. Without them, a player performs on any side, dribbles like the average of passing and shooting, takes set pieces like they pass, and heads according to tackling and shooting, whichever is better counting double.
- **Lineup:** besides the positions of ESMS+ (`DF Name`), the usual names: `CB`, `LB`, `RB`, `LWB`, `RWB`, `CDM`, `CM`, `LM`, `RM`, `CAM`, `LW`, `RW` and `ST`. An instruction goes after them: `LB:DEF Name`. Wing-backs are full-backs with `OFF`. For anything without a name, line, side and instruction: `AM:L Name`, `DF::OFF Name`. `CK: Name` takes the corners, `FK: Name` the free kicks and `MARK: Name Rival` follows a rival. They go after `PK:`. In orders, `SUB 9 16 LW IF MIN >= 60`.
- **Result:** `zones` in each team, `zone` in each chance, `dribbles` and `dribblesWon` in each player. With `Heading`, `header` in each chance, and `headers`, `headedGoals` and `headersWon` in each player.
- **Half-time:** `playFirstHalf(input)` returns the first half, without the seed, and `playMatch({ ...input, halfTime: [home, away] })` plays that same first half and goes on with the changes. Everything else must be the same in both calls. `validateHalfTime` returns the problems of the changes. Do not let the seed reach the players before the end: with it, the second half can be played in advance.

The numbers are tuned so that goals, shots, tackles and cards stay close to those of ESMS+.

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
