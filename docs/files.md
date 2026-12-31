# Data files

Everything is plain text and can also be passed as objects: `PlayerRecord`, `Lineup` and `Config` are exported as types. Working with objects also allows names with spaces; in the files, words are separated by spaces and `_` stands for one.

Marked with **v2**, what 1.0.0 does not have.

## Rosters

Two header lines and one line per player, with 27 columns:

| Column | Contents |
|---|---|
| `Name Age Nat` | Name without spaces, age and nationality |
| `St Tk Ps Sh` | Goalkeeping, tackling, passing and shooting |
| `Ag` | Aggression |
| `KAb TAb PAb SAb` | Ability of each of those skills, from 1 to 999: the progress towards the next point. 300 is a good start |
| `Gam Sub Min Mom` | Matches, as a substitute, minutes and player of the match |
| `Sav Con Ktk Kps Sht Gls Ass` | Saves, goals against, tackles, key passes, shots, goals and assists |
| `DP` | Disciplinary points |
| `Inj Sus` | Matches out through injury and suspension |
| `Fit` | Fitness, up to 100 |

**v2**, optional, at the end: `Sd Dr Sp DAb SpA` (32 columns) and, after them, `Hd HAb` (34 columns).

| Column | Contents | If it is missing |
|---|---|---|
| `Sd` | Sides where the player performs: `L`, `C`, `R` or several, like `LC` | All of them |
| `Dr`, `DAb` | Dribbling and its ability | Average of passing and shooting |
| `Sp`, `SpA` | Set pieces and its ability | The same as passing |
| `Hd`, `HAb` | Heading and its ability | From tackling and shooting; the better one counts double |

## Lineups

```
amb                  team code
N                    tactic: A B C D E F G K L N P S T V W

GK Ostrel            11 starters, the goalkeeper first
DF Varnick
...

GK Whitlam           substitutes: exactly Bench_Size
...

PK: Bassimbo         penalty taker
AGG 10               aggression, from 1 to 20
SUB 9 16 FW IF MIN >= 60
```

The explanations on the right are not part of the file.

- Positions: `GK`, `DF`, `DM`, `MF`, `AM` and `FW`.
- `parseLineup(text, benchSize)` expects 5 substitutes unless told otherwise. Pass `Bench_Size` if you change it.
- `validateLineup` returns the problems that prevent playing. Call it before `playMatch`, which does not check everything.
- `replaceUnavailable` covers those injured or suspended.

**v2:**

| Name | Line | Side |
|---|---|---|
| `CB` `LB` `RB` | `DF` | centre, left, right |
| `LWB` `RWB` | `DF` | left, right, with the instruction `OFF` |
| `CDM` | `DM` | centre |
| `CM` `LM` `RM` | `MF` | centre, left, right |
| `CAM` | `AM` | centre |
| `LW` `RW` `ST` | `FW` | left, right, centre |

- An instruction goes after the position: `LB:DEF Name`. They are `OFF`, `DEF`, `IN` and `OUT`.
- For anything without a name, line, side and instruction: `AM:L Name`, `DF::OFF Name`.
- After `PK:`, optional: `CK: Name` (corners), `FK: Name` (free kicks) and `MARK: Name Rival` (man marking).

## Orders

What the team does during the match, one per line:

| Order | Effect |
|---|---|
| `SUB 9 16 FW IF ...` | Number 9 goes off and 16 comes on, as `FW` |
| `SUB DF 13 DF IF ...` | The one going off is the defender doing worst or, with the condition `INJURED`, the injured player |
| `TACTIC A IF ...` | Changes the tactic |
| `CHANGEPOS 7 AM IF ...` | Changes the position of number 7 |
| `CHANGEAGG 15 IF ...` | Changes the aggression |

Numbers are places in the lineup: 1 to 11 the starters, 12 onwards the bench.

| Condition | Is met when |
|---|---|
| `MIN >= 60` | It is minute 60 or later |
| `SCORE <= -1` | The team is losing: it is the goal difference |
| `SHOTS >= 5` | The team has 5 more shots than the rival |
| `RED DF`, `YELLOW 5`, `INJURED MF` | It has just happened to a player in that position, or with that number |
| `RED ODF` | The same, to the rival: position with an `O` before |

- Operators: `=`, `>=` and `<=`, with spaces around. No commas.
- Several conditions must all be met: `TACTIC A IF MIN >= 70 SCORE <= -1`. A type cannot be repeated in the same order.
- A tactic only changes if exactly one tactic order of the team is met at that moment.
- `MIN >= 46` can already be met in the added time of the first half.

## `league.dat`

One `Key = value` per line, and the team names under `Abbrevations:` (spelled like that in the original). In code, `config.values` holds text: `config.values.Bench_Size = '7'`.

The file keeps every key of ESMS+, but the engine only reads these:

| Key | Default | Meaning |
|---|---|---|
| `Home_Bonus` | 400 | Added to the chances of the home team, out of 10000 each minute |
| `Max_Chance` | 100 | Limit of the chance per minute, in % |
| `Num_Substitutions`, `Bench_Size` | 3, 5 | Substitutions and substitutes |
| `Min_DF` `Max_DF` `Min_MF` `Max_MF` `Min_FW` `Max_FW` | 3 5 0 6 1 4 | Limits of the formation. All midfielders count for `MF` |
| `Max_DM`, `Max_AM` | 2, 3 | Defensive and attacking midfielders at most |
| `Fitness`, `FitFactor` | 1, 25 | Whether fitness counts, and what is recovered between matches |
| `T_Tactic` | 90 | Performance with the tactic `T`, in % |
| `Skill_Abs` | 1 | Improving is harder for the better ones |
| `AB_...` | | Ability points for each action |
| `DP_for_Yellow`, `DP_for_Red`, `Suspension_margin` | 2, 10, 10 | Disciplinary points |
| `Games` | Friendly | Name of the competition, for the commentary |

Neutral ground and extra time are not keys but options of `playMatch`: `neutral` and `extraTime`.

**v2** adds the switches and levels of [additions.md](additions.md) and `Skill_Scale`.

## `tactics.dat`

`N:DF [1.00, 0.60, 0.20]` is how much a defender contributes in tackling, passing and shooting with the tactic `N`. `AvsD:FW [...]` replaces that line against a certain tactic. Older 8-tactic files (`A C D E L N P T`) can still be read; if a lineup, an order or a change at half-time uses a tactic that is missing from the file, `playMatch` throws an error before the match starts.

## Phrases

`[EVENT] {text}`, several for the same event if wanted. `%s` and `%d` are filled in order, and `<t1>`, `<t2>`, `<g1>`, `<g2>`, `<ref>` and `<venue>` are the teams, the goalkeepers, the referee and the stadium.

To translate, start from `data/phrases.en.dat` and **keep the number of phrases per event and their placeholders**: then a seed gives the same match in every language.

The texts of the summary and of the validation messages are apart, in `src/locales/`.
