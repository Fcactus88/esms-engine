# What version 2 adds

None of this is in 1.0.0 or in ESMS+. Each addition has a switch in `league.dat`, 0 by default. With all of them off, a match is the same as in 1.0.0, even if the roster and the lineup have the new data.

```ts
const config = withMode(parseConfig(text), 'extended');
config.values.Side_Level = '4';                 // values are text
```

| Mode | What it sets |
|---|---|
| `classic` | Every switch off: the match of ESMS+ |
| `extended` | Every switch on, also `Half_Time`, and the levels at 3 |
| `custom` | What `modeOf` returns for anything in between |

`withMode` returns a new configuration and leaves the rest as it is: home bonus, substitutions, limits and also `Skill_Scale`, which depends on the rosters. `extend(config, [...])` turns on only some additions; without a list, all except `Half_Time`.

The numbers are our own, tuned by simulation so that the game stays close to ESMS+. Between the two sample teams, 4000 matches on neutral ground, per match:

| | Goals | Shots | On target | Corners | Fouls | Yellows | Reds |
|---|---|---|---|---|---|---|---|
| Everything off | 3.42 | 24.9 | 12.9 | 4.2 | 17.2 | 2.13 | 0.19 |
| `extend(config)` | 3.41 | 24.7 | 12.6 | 4.4 | 17.1 | 2.15 | 0.20 |

## The additions

| Switch | What it does | Level |
|---|---|---|
| `Zones` | Each attack comes from the left, the centre or the right. Teams attack more where they are strong and the rival leaves room; the less cover there, the harder to stop. Always attacking from the same place is easier to read. A player out of their sides (`Sd`) gives `Side_Factor` % (75) | `Side_Level`, for playing out of side |
| `Set_Pieces` | Corners, free kicks and penalties use the set piece skill. The lineup says who takes them; otherwise, the best one on the pitch | `Set_Pieces_Level` |
| `Dribbling` | In plays without a pass, the attacker may take on a defender: dribbling against tackling. Getting past makes the play harder to cut and the shot better; failing, the opposite | `Dribbling_Level` |
| `Heading` | Some passes are crosses, above all from the wings, and most corners are headed: the heading of the attacker against that of the marker | `Heading_Level` |
| `Pressing` | An aggressive team cuts more plays, but tires more. A calm one, the opposite. The usual is `AGG` 10 with players of `Ag` 25 | `Pressing_Level` |
| `Age` | From 30 on, players tire more. In training, skills fade from 32, or 35 for goalkeepers | `Age_Level` |
| `Instructions` | `OFF` and `DEF` move a quarter of a player's work to the other end of the pitch. `IN` and `OUT` move them inside or wide, and need `Zones`. Also man marking | `Instructions_Level` |
| `Crowding` | From the third player in the middle of a line (defence, midfield or attack), each loses `Crowding_Loss` % (3) for every one beyond the second. Needs `Zones` | `Crowding_Level` |
| `Referees` | `playMatch({ referee: { name, strictness } })`. Strictness, from 1 to 20, changes a little how many fouls are given and a lot how many cards. With 10, or without a referee, nothing changes | `Referees_Level` |
| `Training` | Weekly training, with `trainRoster` | – |
| `Half_Time` | A pause at half-time | – |

**Man marking** (`MARK: Name Rival`, with `Instructions`): the target loses part of their passing and shooting, and the marker about a fifth of their game, more if they are on different sides. The marker must be a defender or a defensive or central midfielder.

## Levels

From 1 (hardly at all) to 5 (a lot). With 3, or without the key, each addition has its usual strength. `LEVELS` has the exact multipliers. They are meant for tuning a competition: use the same ones for every team.

Goal difference per match that each decision is worth, measured with the sample team against itself, and with the same team at half its skills (3000 matches per case, ±0.05 to ±0.07). `npm run lab` repeats it: see [development.md](development.md#the-laboratory).

| Decision | Level 3 | Level 4 | Level 5 | Weak, 3 | Weak, 4 | Weak, 5 |
|---|---|---|---|---|---|---|
| Four players out of their side | −0.53 | −0.77 | −1.06 | −0.54 | −0.81 | −1.10 |
| Crowding the middle | −0.24 | −0.39 | −0.71 | −0.28 | −0.45 | −0.73 |
| A set piece taker of 18 instead of 1 | +0.17 | +0.32 | +0.47 | +0.23 | +0.40 | +0.59 |
| Forwards with dribbling of 18 instead of 1 | +0.12 | +0.24 | +0.38 | +0.20 | +0.30 | +0.41 |
| Defenders and forwards with heading of 18 instead of 1 | +0.21 | +0.36 | +0.50 | +0.31 | +0.56 | +0.67 |
| Pressing: `AGG` 20 against 1 | +0.15 | +0.23 | +0.31 | +0.21 | +0.34 | +0.45 |
| Senseless individual instructions | −0.29 | −0.37 | −0.54 | −0.31 | −0.44 | −0.60 |
| A team aged 35 against one aged 25 | −0.38 | −0.65 | −0.98 | −0.32 | −0.65 | −0.94 |

Other effects, at level 3:

- **Pressing:** `AGG` 20 is worth +0.13 goals against 10, for 1.22 yellows instead of 1.05 and a point and a half less of fitness at the end.
- **Referees:** with strictness 1, 10 and 20, about 1.0, 2.1 and 3.4 yellows per match, and 0.06, 0.20 and 0.48 reds.
- **Man marking** hardly pays off at any level: what it takes from the target, the marker pays.
- **Set pieces:** if no taker reaches 16 (80 out of 100), raising the level lowers the goals.

## Skills up to 100

`Skill_Scale = 100` allows skills from 1 to 100. The match is worked out in points of ESMS+, with decimals: 90 against 60 is the same match as 18 against 12, and every point counts. Players progress at the same pace, in smaller steps, and never leave the scale.

`scaleRoster(roster, 20, 100)` converts a roster, keeping the progress of each player. Aggression does not change. The sample teams are on 20.

Do not put skills up to 100 in a roster without changing `Skill_Scale`: the formulas would give one-sided matches.

## Pause at half-time

```ts
config.values.Half_Time = '1';
const input = { config, tactics, phrases, home, away, seed };

const half = playFirstHalf(input);            // score, players, fitness, substitutions left, commentary
const changes = { tactic: 'A', substitutions: [{ playerOut: 'Kovatrel', playerIn: 'Nyholt' }] };
const problems = validateHalfTime(half.teams[0], changes, config);
const result = playMatch({ ...input, halfTime: [changes, undefined] });
```

- `playMatch` plays the same first half again and goes on with the changes. Everything else must be the same in both calls, so keep a copy of it.
- They can change `tactic`, `aggression`, `substitutions` and `positions`. The orders of the lineup go on, unless `cancelOrders` is true.
- **Do not let the seed reach the players before the end:** with it, the second half can be played in advance. `playFirstHalf` does not return it.

## Weekly training

```ts
const { roster, changes } = trainRoster(home.roster, { skill: 'ps', minutes: { Lindqvarn: 90 } }, config);
```

Call it once a week. The team works on one skill (`st`, `tk`, `ps`, `sh`, `dr`, `sp` or `he`). Young players learn more, and so do those who play: with no minutes, a fifth. The better the skill, the slower it improves. `Training_Points` (60) sets the pace: a whole season on the same skill is about one point per player.

## New data in the result

| Switch | Where | Fields |
|---|---|---|
| `Zones` | team; chances in `events` | `zones` (attacks from each side); `zone` |
| `Dribbling` | player | `dribbles`, `dribblesWon`, `dab` |
| `Set_Pieces` | player | `spab` |
| `Heading` | player; `events` | `headers`, `headedGoals`, `headersWon`, `hab`; `header` |
| `Instructions` | `events` | the type `marking` |

Sides are always as seen by the team itself: its left is the rival's right.
