# Working on the engine

## Getting started

Node 24 or later and no dependencies.

```
git clone -b v2 https://github.com/ulileiva/esms-engine
cd esms-engine
npm install        # builds dist/
npm test
npm run match -- 1003 --extended
```

The code is TypeScript that Node runs directly, without compiling. Applications use `dist/`, so run `npm run build` after changing `src/`.

## Where things are

| File | Contents |
|---|---|
| `src/index.ts` | What an application can import. The rest is internal |
| `src/match.ts` | The match. It follows the original step by step |
| `src/halftime.ts` | Types and validation of the pause at half-time |
| `src/data.ts` | Formats, validation, switches (`EXTENSIONS`), levels (`LEVELS`) and scale |
| `src/updater.ts` | Effect of a match on the roster, and training |
| `src/replacements.ts` | Covering those who cannot play |
| `src/summary.ts`, `src/locales/` | Summary and messages, in English and Spanish |
| `src/ext.ts` | 80-bit arithmetic |
| `src/random.ts`, `src/phrases.ts` | Randomness and phrases |
| `src/data-dir.ts` | Folder of the data files. The only part of the library that needs a disk |
| `src/cli.ts`, `src/compare.ts` | Console commands |
| `lab/` | The laboratory, to measure changes. Not part of the package |

## What must not break

1. **With every switch off, a match is the same as in 1.0.0**, to the last letter. That is what makes the engine comparable with the original. `test/v1.test.ts` checks it with 400 matches.
2. **The order of the draws is part of the result.** One more `random()`, one less, or two swapped, and every match changes. A new draw goes behind its switch.
3. **Rounding too.** The original computes with 80 bits, and a result that falls just on the other side of an integer changes the match. `ext.ts` reproduces it, and ordinary numbers are only used where they cannot change the result. Do not simplify those operations without comparing thousands of matches.
4. **Quirks of the original stay**, unless they stop the match. They are commented where they happen.
5. **No disk, network or clock in the library**, except the date in the header of the commentary, which can be passed.
6. **The functions do not change what they are given:** they return new rosters.

## Adding something

1. A switch in `data/league.dat`, at 0, and in `EXTENSIONS`. If its strength should be adjustable, a level in `LEVELS`, with 1 in the middle.
2. New data for players or lineups is optional, with a sensible value when it is missing. Old files must still be read, and written the same.
3. The code, in `match.ts`, only behind its switch.
4. New phrases in both languages, with the same number of variants and placeholders.
5. If it has a number to adjust, its usual value in `USUAL`, for the modes.
6. Tests in `test/extended.test.ts`: that it has the effect intended, and that it does nothing when off.
7. Measure it with the [laboratory](#the-laboratory): goals, shots, tackles and cards should stay close to those without it. With 3000 matches the margin is about ±0.06 goals, so do not trust smaller differences.
8. Document it in [additions.md](additions.md) and in the [changelog](../CHANGELOG.md).

## The laboratory

`npm run lab` plays a sample team against itself on neutral ground, thousands of times, with one thing changed. The difference in goals is what that thing is worth. The seeds are always the same.

```
npm run lab                                            # every case, with all the additions on
npm run lab -- heading age --matches=5000              # some of them, with a smaller margin
npm run lab -- heading --set=Heading_Level=5 --vs=     # a value against the usual ones
npm run lab -- normal --set=classic,Heading=1 --vs=classic
npm run lab -- --home="he=18:CB,ST; tactic=A" --away="tk=+2:DF"
npm run lab -- set-pieces --strength=50 --set=Skill_Scale=100
```

- `--set` and `--vs`: `classic` or `extended` (by default) and any value of `league.dat`. With `--vs`, the row `change` compares match by match with the same seed.
- `--home` and `--away`: what is changed in each team, separated by `;`. Skills, always out of 20 (`he=18`, `tk=+2`), `ag`, `age` and `fit`, for the whole roster or, after a colon, for some starters (`DF`, `CB`, `TAKERS`); `tactic`, `aggression`, `formation`, `instruction=OFF:CB`, `order=TACTIC A IF MIN = 60`, `side=swap` and `mark=best`.
- `--strength`: percentage of their skills both teams keep, to measure with weaker ones.
- `hash` identifies the matches of a case, commentary and all. After a change that should not alter anything, such as a faster calculation, it must be the same with the same `--matches`.

A new addition needs its case in `CASES`, in `lab/lab.ts`.

## Tests

| File | What it checks |
|---|---|
| `test/match.test.ts` | A fixed match, 300 matches in both languages and, if they are there, matches of the original |
| `test/v1.test.ts` | That 400 matches are still those of 1.0.0, also in classic mode with the new data |
| `test/extended.test.ts` | The additions, one by one and together, and that they do nothing when off |
| `test/data.test.ts` | Data files and phrases |
| `test/ext.test.ts` | Exact rounding |
| `test/lab.test.ts` | That the laboratory measures what it says |

`test/v1/` has the data files of 1.0.0 and a fingerprint of each match, written by the code of 1.0.0. If that test fails, fix the code: **never write the fingerprints again to make it pass**.

`test/expected/amb-sto-1003.txt` is a complete match. If it changes without meaning to, something altered the draws.

Matches played by `ESMS.exe` are not in the repository because their licence is unclear, so those tests are skipped. If you have the original, put each match in `test/matches/<home>-<away>-<name>/`, with its data files, `rnd.txt` and the commentary, and the original phrases in `test/matches/language.dat`, and run `npm run compare`.
