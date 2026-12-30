# Changelog

## 2.0.0 (in development)

Branch `v2`. It has no numbered versions until it is finished. With the additions off, matches are the same as in 1.0.0.

**Added**, each with its own switch, off by default:

- `Zones`: attacks from the left, the centre or the right, and players with a preferred side.
- `Set_Pieces` and `Dribbling`, each with a new skill.
- `Age`: veterans tire more.
- `Instructions`: individual instructions and man marking.
- `Training`: weekly training, with `trainRoster`.
- `Heading`: crosses and headed corners, with a new heading skill.
- `Crowding`: too many players in the middle of a line get in each other's way.
- `Referees`: a named referee, from lenient to strict.
- `Pressing`: aggressive teams cut more plays and tire more.
- `Half_Time`: `playFirstHalf`, `halfTime` in `playMatch` and `validateHalfTime`.
- Seven new single-letter tactic variants in `data/tactics.dat`: `B` (low block), `F` (modern total football), `G` (gegenpressing), `K` (tiki-taka), `S` (conservative control), `V` (vertical transition) and `W` (wing play). The eight classic tactics keep their exact ESMS+ 3.40 values and older 8-tactic files can still be read.

**Also new:**

- `withMode(config, 'classic' | 'extended')` and `modeOf(config)`, to choose between ESMS+ as it was and everything in version 2.
- 400 matches of 1.0.0 as a reference in the tests, so that no change can alter the original match unnoticed.
- Usual position names (`LB`, `CDM`, `LW`...) in lineups and orders.
- Levels from 1 to 5 for how much each addition matters.
- `Skill_Scale`: skills up to 20 or up to 100, and `scaleRoster` to convert a roster.
- Installing the package builds `dist/` in plain JavaScript, because Node does not run TypeScript inside `node_modules`.
- Matches take less than half the time, with the same results.

**Breaking:** `DATA_DIR` is imported from `esms-engine/data-dir`, so the main entry needs no disk.

## 1.0.0

Branch `main`. TypeScript port of ESMS+ 3.40:

- The match (`playMatch`), with the same result and commentary as `ESMS.exe`.
- The roster updater (`updateRoster`), equivalent to option 11 of `Roster_Changer.exe`.
- Validation of lineups, replacement of unavailable players and a short summary of the match. These are not in the original.
- Commentary phrases of its own, in English and Spanish, and two sample teams.

## Moving from 1.0.0 to 2.0.0

1. Import `DATA_DIR` from `esms-engine/data-dir`. Everything else that 1.0.0 exported is still in `esms-engine`.
2. Rosters, lineups and `league.dat` of version 1 work as they are. Missing switches count as off.
3. If you have your own phrase file and turn on additions, add the phrases of `CROSS`, `HEADER`, `HEADER_CLEARED`, `DRIBBLE_LOST` and `MARKING`. Without them the match throws an error when it needs one.
4. An old `league.dat` may have `Referees` with another meaning. Here it is the switch for the strictness of the referee: leave it at 0 if you do not want it.
