# Contributing

Thanks for helping. Issues and pull requests are welcome, in English or Spanish. Code, comments and documentation are written in English.

For anything big, open an issue first, so that we agree on the idea before you spend time on it.

## Sending a change

You do not need any permission on this repository: work on your own copy and propose the change.

1. Fork the repository on GitHub. The work happens in `v2`, the default branch; `main` stays at 1.0.0.
2. Clone your fork and create a branch **from `v2`**. Node 24 or later, no dependencies.

   ```
   git clone -b v2 https://github.com/<your-user>/esms-engine
   cd esms-engine
   npm install
   git switch -c new-tactics
   ```

3. Make the change and run `npm test`. Two tests are skipped without the matches of the original: that is normal.
4. Push the branch to your fork and open the pull request **against `v2`**. GitHub runs the tests on it; the first time, the maintainer may have to approve the run.

In the pull request, say what changes, why, and what you measured. One subject per pull request. The maintainer reviews it and merges it.

## What a change must respect

- **With every addition off, a match is the same as in 1.0.0**, to the last letter. `test/v1.test.ts` checks it. If it fails, fix the code: never regenerate the fingerprints in `test/v1/`.
- **Everything new is optional and off by default**, and files written before it can still be read.
- **No new dependencies**, and no disk, network or clock in the library.
- **Nothing from the original without a clear licence**: no phrases, matches or files of `ESMS.exe`.
- **Invented names only**: no real players or clubs.

[docs/development.md](docs/development.md) explains how the code is organised and the steps to add something.

## New tactics

A tactic is a letter with a table in `data/tactics.dat`: how much each position contributes in tackling, passing and shooting. The format is in [docs/files.md](docs/files.md#tacticsdat), and what the numbers do, in [docs/match.md](docs/match.md).

- **Do not change the existing tactics.** `A C D E L N P T` keep the values of ESMS+ 3.40. A new one uses a free letter.
- **The five general lines are needed**: `DF`, `DM`, `MF`, `AM` and `FW`. The `XvsY` lines, against a certain tactic, are optional. Remember the other direction too: how the existing tactics do against yours.
- **The letter also goes in `TACTICS`**, in `src/data.ts`. That alone is not enough: `parseTactics` rejects a file in which any tactic is missing, so older `tactics.dat` files, such as the one in `test/v1/`, would stop working. They must still be read, and choosing a tactic the file does not have must give a clear error.
- **Add tests**: that the tactic can be played, and that older files still work.
- **Document it** in `docs/match.md`, in the list of tactics of `docs/files.md` and in `CHANGELOG.md`.

Measure it with the laboratory, against each of the other tactics. For a new tactic `X`:

```
npm run lab -- --home="tactic=X" --away="tactic=N" --matches=3000
```

`effect` is the difference in goals in favour of `X`. A good tactic has strong and weak rivals: if it beats all of them, it is too strong. Include the results in the pull request.

## Licence

The project is GPL v2 or later (see [LICENSE](LICENSE)). By sending a change you agree to publish it under the same licence, and you confirm that you have the right to do so.
