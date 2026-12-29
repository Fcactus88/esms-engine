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
7. Measure it: goals, shots, tackles and cards should stay close to those without it. With 3000 matches the margin is about ±0.06 goals, so do not trust smaller differences.
8. Document it in [additions.md](additions.md) and in the [changelog](../CHANGELOG.md).

## Tests

| File | What it checks |
|---|---|
| `test/match.test.ts` | A fixed match, 300 matches in both languages and, if they are there, matches of the original |
| `test/v1.test.ts` | That 400 matches are still those of 1.0.0, also in classic mode with the new data |
| `test/extended.test.ts` | The additions, one by one and together, and that they do nothing when off |
| `test/data.test.ts` | Data files and phrases |
| `test/ext.test.ts` | Exact rounding |

`test/v1/` has the data files of 1.0.0 and a fingerprint of each match, written by the code of 1.0.0. If that test fails, fix the code: **never write the fingerprints again to make it pass**.

`test/expected/amb-sto-1003.txt` is a complete match. If it changes without meaning to, something altered the draws.

Matches played by `ESMS.exe` are not in the repository because their licence is unclear, so those tests are skipped. If you have the original, put each match in `test/matches/<home>-<away>-<name>/`, with its data files, `rnd.txt` and the commentary, and the original phrases in `test/matches/language.dat`, and run `npm run compare`.
