# How a match is played

This is the match of ESMS+ 3.40, the same in both versions. What version 2 adds on top is in [additions.md](additions.md). The code is in `src/match.ts`, whose functions keep the names of the original.

Chances written as "out of 10000" are how the engine draws them: `randomp(p)` is true `p` times out of 10000.

## The players

| Skill | Used for |
|---|---|
| `St` goalkeeping | Saves, corners and penalties. Only counts for the goalkeeper |
| `Tk` tackling | Cutting the rival's plays, and having fewer chances against |
| `Ps` passing | Creating chances, assisting and possession. Counts double than shooting for creating |
| `Sh` shooting | Creating chances, being the one who shoots, hitting the target and scoring |
| `Ag` aggression | Fouls, cards and injuries of the rival |

Skills are designed for a scale up to 20.

**Contribution.** Each outfield player gives tackling, passing and shooting: `multiplier × skill × fatigue`, cut to two decimals. The multiplier depends on the player's position, the team's tactic and the rival's tactic (`tactics.dat`). The team is the sum of its players.

**Fatigue.** It starts at the player's fitness (100 is 1) if `Fitness` is on, and is multiplied by 0.996 every minute, except for the goalkeeper. Those on the pitch recover 15 minutes at half-time and 10 before extra time.

**Tactics.** The eight classic tactics from ESMS+ are `N` normal, `A` attacking, `D` defensive, `C` counter-attack, `L` long ball, `P` passing, `E` European and `T` total. With `T` everybody performs at `T_Tactic` % (90).

Version 2 adds seven single-letter variants (without touching the classic eight or their mutual matchups):

| Code | Tactic | Variant of | Strong against | Weak against |
|---|---|---|---|---|
| `B` | Low block / Catenaccio | `D`, `C` | `A`, `L`, `V`, `T` | `K`, `P`, `E`, `N` |
| `F` | Modern total football | `T` *(no penalty)* | `E`, `N`, `W`, `T` | `G`, `S`, `A` |
| `G` | Gegenpressing / High press | `A`, `E` | `P`, `K`, `F`, `T` | `L`, `V`, `C`, `N` |
| `K` | Tiki-taka / Vertical possession | `P` | `D`, `B`, `N`, `T` | `G`, `C`, `V` |
| `S` | Conservative control / Double pivot | `N`, `E`, `D` | `N`, `V`, `F`, `T` | `E`, `P`, `W` |
| `V` | Vertical transition / Direct wingers | `C`, `L` | `G`, `A`, `K`, `T` | `B`, `S`, `P`, `N` |
| `W` | Wing play / Crossing | `L`, `A` | `C`, `S`, `T` | `L`, `P`, `F` |

## Each minute

The match lasts 90 minutes plus 1 to 4 minutes of added time in each half. Every minute:

1. Possession is drawn, players tire and contributions are worked out again.
2. The orders of both teams are checked.
3. For each team, home first: a possible chance, a possible foul and a possible injury.

## A chance

**Is there one?** Out of 10000:

```
1.65 × (aggression / 50 + 800 × ratio²) + 250 + home bonus
ratio = (shooting / 3.1 + 2 × passing / 3.1) / (rival's tackling + 1)
```

The home bonus is `Home_Bonus` (400), and 0 on neutral ground. As the ratio is squared, a team twice as good has about four times as many chances.

**What happens then:**

| Step | Out of 10000 |
|---|---|
| Own goal | 8 |
| It comes from a pass | 7250 |
| The defence cuts it | `3700 × 3 × rival's tackling / (2 × passing + shooting)` |
| The shot is on target | `(5350 + 50 × shooting) × fatigue + 1` |
| It is a goal | `250 × shooting × fatigue − 208 × goalkeeping + 3150` |
| A goal is disallowed | 300 |
| Corner after a tackle, a save or a miss | 1200 |

The last formulas use loose points and not proportions, so they only make sense with skills around 20. That is why version 2 has `Skill_Scale` instead of accepting larger numbers.

The original decides what happens with some players and draws others to tell it. The port keeps this, because the order of the draws is part of the result.

## Fouls, cards and penalties

With `S` the sum of `Ag` of those playing and `AGG` the aggression of the lineup (1 to 20), the team's aggression is `0.75 × S + 0.025 × AGG × S`.

- **Foul:** `aggression × 13/16 + 100` out of 10000 each minute. Players commit them in proportion to their `Ag`.
- **Penalty:** 120 out of 10000 fouls; 7450 if the goalkeeper commits it.
- **Card:** first a straight red is drawn (85), then a yellow (3600) and then a warning (6350). A second warning is a yellow.
- **Penalty goal:** `8200 + 150 × (shooting − goalkeeping)`.

In 1.0.0, or without `Pressing`, being aggressive hardly helps: it adds almost nothing to the chances and brings fouls, cards and suspensions.

## Injuries, red cards and substitutions

- **Injury:** with `Fitness` on, `(150 + rival's aggression) / 100` out of 10000 each minute. The lower the fitness at kick-off, the likelier to be the one injured.
- An injured player is replaced from the bench if there are substitutions left. If the goalkeeper goes, the substitute goalkeeper comes on, or the best one available goes in goal.
- There are no substitutions because of tiredness: they have to be ordered. See the orders in [files.md](files.md#orders).

## After the 90 minutes

- With `extraTime: true`, a draw goes to extra time (30 minutes) and, if needed, to a penalty shootout.
- **Abilities.** Each action adds points to the ability of its skill (`AB_...` in `league.dat`). With `Skill_Abs` on, each adds `AB − skill`, so improving is harder for the better ones.
- **Player of the match:** the highest sum of goals, assists, saves, tackles and key passes, minus cards and goals against.

## Applying the match to the roster

`updateRoster(roster, players, config, seed)` returns a new roster and the list of changes, and does this in order:

1. Everyone injured or suspended serves one match.
2. Adds the statistics.
3. **Skills:** an ability above 999 raises the skill by one; at 0 or less, it lowers it.
4. **Suspension:** each time the disciplinary points reach a new multiple of `Suspension_margin` (10): one match for the first, two for the second and so on. A yellow is worth 2 and a red 10.
5. **Injury:** out for 0 to 3 matches: about 30 %, 30 %, 25 % and 15 %.
6. **Fitness:** everyone recovers `FitFactor` (25) up to 100, a little less if they are very tired. Playing 90 minutes from 100 leaves a player at about 93 for the next match.

Call it for both teams after each match, also for those who did not play.

## What `playMatch` returns

| Field | Contents |
|---|---|
| `teams` | Goals, shots, possession, corners, cards, fouls and tackles of each team, and the statistics of each player |
| `events` | What happened, in order, with minute, team, players and score |
| `commentary` | The whole commentary. With the original's phrases, identical to its file |
| `manOfTheMatch`, `extraTimePlayed`, `shootout` | As their names say |
| `stt` | The statistics in the format of the original |
| `warnings` | Moments where the original would have crashed or misread an order. The match goes on |
| `seed` | The seed used |

In `events`, `player` is the main one and `other` the second: scorer and assister, player coming on and going off, shooter and goalkeeper. In an own goal, `team` is the team that benefits and `player` the rival who scored it. `detail` tells more: `saved`, `off-target`, `one-on-one-saved`, `one-on-one-missed`, `one-on-one-cleared`, `straight-red`, `second-yellow`, or the new tactic or position.

## Randomness

- The generator is that of the Windows C library, the one `ESMS.exe` uses.
- Same data, lineups and seed: same match. Change anything and the whole match changes.
- Choosing a commentary phrase uses randomness if there is more than one. So **the phrase file is part of the match**: with a different number of variants, the same seed gives another match.
- The sample files in English and Spanish have the same number of variants, so they give the same match.

## What was fixed

The original stops or misbehaves in a few cases. Here the match goes on, and `warnings` tells:

- It quits if a change or a red card leaves the formation out of the limits.
- It crashes with one of its phrases, which has a formatting mistake.
- Some draws may choose a player who does not exist.
- An order with two conditions on cards or injuries may be misread.
