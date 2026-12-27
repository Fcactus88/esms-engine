// ESMS engine. Port of ESMS+ (based on ESMS, (C) 1998-2005 Eli Bendersky). GPL v2 or later.
//
// What Roster_Changer.exe does with option 11: counts down suspensions and injuries, adds the match and recovers fitness.
import { Random } from './random.ts';
import { num, skillUnit, strength, type Config, type PlayerRecord } from './data.ts';
import type { PlayerStats } from './match.ts';

export type PlayerChange = {
  player: string;
  type: 'up' | 'down' | 'suspension' | 'injury' | 'back-from-suspension' | 'back-from-injury';
  /** Skill that changes, or matches out. */
  detail: string | number;
};

/** A skill and its ability. */
const ABILITIES = [['kab', 'st'], ['tab', 'tk'], ['pab', 'ps'], ['sab', 'sh'], ['dab', 'dr'], ['spab', 'sp'], ['hab', 'he']] as const;
type Skill = (typeof ABILITIES)[number][1];

/** Fitness recovery: [minimum fitness, amount subtracted from FitFactor]. */
const RECOVERY = [[87, 0], [85, 1], [78, 2], [74, 3], [72, 4], [68, 5], [64, 6], [60, 7], [56, 8], [52, 9]];

/** unit: see skillUnit. */
function rerate(j: PlayerRecord, changes: PlayerChange[], unit: number) {
  for (const [ab, h] of ABILITIES) {
    let points = j[ab], skill = j[h];
    if (points === undefined || skill === undefined) continue;
    if (unit !== 1) {
      // Not in ESMS+: with smaller points several can come at once, and skills stay between 1 and the top.
      const before = skill, top = 20 * unit;
      while (points > 999 && skill < top) { points -= 999; skill++; }
      while (points <= 0 && skill > 1) { points += 999; skill--; }
      if (skill !== before) changes.push({ player: j.name, type: skill > before ? 'up' : 'down', detail: h });
      j[ab] = Math.min(999, Math.max(1, points)); j[h] = skill;
      continue;
    }
    if (points > 999) { points -= 999; skill++; changes.push({ player: j.name, type: 'up', detail: h }); }
    if (points <= 0) { points += 999; skill--; changes.push({ player: j.name, type: 'down', detail: h }); }
    j[ab] = points; j[h] = skill;
  }
}

/** Returns the new roster and leaves the given one untouched. seed: only for the length of injuries. */
export function updateRoster(roster: PlayerRecord[], match: PlayerStats[], config: Config, seed: number | Random): { roster: PlayerRecord[]; changes: PlayerChange[] } {
  const rng = typeof seed === 'number' ? new Random(seed) : seed;
  const margin = num(config, 'Suspension_margin', 10), factor = num(config, 'FitFactor', 25), changes: PlayerChange[] = [];
  const js = roster.map(j => ({ ...j })), unit = skillUnit(config);

  for (const j of js) for (const [k, type] of [['sus', 'back-from-suspension'], ['inj', 'back-from-injury']] as const) {
    if (j[k] === 1) changes.push({ player: j.name, type, detail: 0 });
    j[k] = Math.max(0, j[k] - 1);
  }

  for (const e of match) {
    const j = js.find(x => x.name === e.name);
    if (!j) throw new Error(`${e.name} is not in the roster`);
    j.gam += e.played; j.sub += e.asSub; j.min += e.minutes; j.mom += e.manOfTheMatch;
    j.sav += e.saves; j.con += e.conceded; j.ktk += e.tackles; j.kps += e.keyPasses;
    j.sht += e.shots; j.gls += e.goals; j.ass += e.assists;
    j.kab += e.kab; j.tab += e.tab; j.pab += e.pab; j.sab += e.sab;
    // Not in ESMS+, and only for players who have them.
    if (j.dr !== undefined && e.dab !== undefined) j.dab = (j.dab ?? 300) + e.dab;
    if (j.sp !== undefined && e.spab !== undefined) j.spab = (j.spab ?? 300) + e.spab;
    if (j.he !== undefined && e.hab !== undefined) j.hab = (j.hab ?? 300) + e.hab;
    j.fit = e.fitness;
    // With Rerate0_999 = 1: above 999 the skill goes up a point; at 0 or less it goes down. Only once per match.
    rerate(j, changes, unit);
    // On crossing a multiple of the margin, as many matches of suspension as multiples reached.
    const total = Math.trunc((j.dp + e.dp) / margin);
    if (Math.trunc(j.dp / margin) < total) {
      j.sus = total;
      changes.push({ player: j.name, type: 'suspension', detail: total });
    }
    j.dp += e.dp;
    if (e.injured) {
      const r = rng.random(10000);
      rng.random(40); // the name of the injury, not used here
      j.inj = r > 2999 && r <= 6000 ? 1 : r < 2999 ? 0 : r > 6000 && r <= 8500 ? 2 : 3;
      changes.push({ player: j.name, type: 'injury', detail: j.inj });
    }
  }

  if (num(config, 'Fitness')) for (const j of js) j.fit = Math.min(100, j.fit + factor - (RECOVERY.find(([f]) => j.fit >= f)?.[1] ?? 10));
  return { roster: js, changes };
}

// ---------- Weekly training: not in ESMS+ ----------

export type Training = {
  /** The skill the team works on this week. */
  skill: Skill;
  /** Minutes each player has played this week. More than 90 do not count. */
  minutes: Record<string, number>;
};

/** How well a player learns at each age: 1.5 up to 18, 1 at 23, 0.5 at 28 and 0.1 from 32. */
const learning = (age: number) => Math.min(1.5, Math.max(0.1, 1 - (age - 23) * 0.1));

/**
 * A week of training, once a week whatever the matches. Does nothing if Training is 0.
 * Who plays learns; who does not, a fifth. The better the skill, the harder to improve. With Age on, from 32 the rest of the skills fade.
 */
export function trainRoster(roster: PlayerRecord[], training: Training, config: Config): { roster: PlayerRecord[]; changes: PlayerChange[] } {
  const js = roster.map(j => ({ ...j })), changes: PlayerChange[] = [];
  if (!num(config, 'Training')) return { roster: js, changes };
  const points = num(config, 'Training_Points', 60), ageOn = num(config, 'Age') !== 0, fading = 8 * strength(config, 'Age_Level'), unit = skillUnit(config);
  for (const j of js) {
    const played = Math.min(90, Math.max(0, training.minutes[j.name] ?? 0)) / 90;
    for (const [ab, h] of ABILITIES) {
      if (j[h] === undefined) continue;
      const skill = j[h] / unit;
      let gain = 0;
      if (h === training.skill && j.inj === 0) gain = points * learning(j.age) * (0.2 + 0.8 * played) * Math.min(1.4, Math.max(0.1, (25 - skill) / 15));
      // Goalkeepers last three years longer.
      else if (ageOn && j[h] > 1) gain = -fading * Math.max(0, j.age - (j.st > j.tk && j.st > j.ps && j.st > j.sh ? 34 : 31));
      j[ab] = (j[ab] ?? 300) + Math.round(gain * unit);
    }
    rerate(j, changes, unit);
  }
  return { roster: js, changes };
}
