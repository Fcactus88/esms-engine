// ESMS engine. Port of ESMS+ (based on ESMS, (C) 1998-2005 Eli Bendersky). GPL v2 or later.
//
// What Roster_Changer.exe does with option 11: counts down suspensions and injuries, adds the match and recovers fitness.
import { Random } from './random.ts';
import { num, type Config, type PlayerRecord } from './data.ts';
import type { PlayerStats } from './match.ts';

export type PlayerChange = {
  player: string;
  type: 'up' | 'down' | 'suspension' | 'injury' | 'back-from-suspension' | 'back-from-injury';
  /** Skill that changes, or matches out. */
  detail: string | number;
};

/** Fitness recovery: [minimum fitness, amount subtracted from FitFactor]. */
const RECOVERY = [[87, 0], [85, 1], [78, 2], [74, 3], [72, 4], [68, 5], [64, 6], [60, 7], [56, 8], [52, 9]];

/** Returns the new roster and leaves the given one untouched. seed: only for the length of injuries. */
export function updateRoster(roster: PlayerRecord[], match: PlayerStats[], config: Config, seed: number | Random): { roster: PlayerRecord[]; changes: PlayerChange[] } {
  const rng = typeof seed === 'number' ? new Random(seed) : seed;
  const margin = num(config, 'Suspension_margin', 10), factor = num(config, 'FitFactor', 25), changes: PlayerChange[] = [];
  const js = roster.map(j => ({ ...j }));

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
    j.fit = e.fitness;
    // With Rerate0_999 = 1: above 999 the skill goes up a point; at 0 or less it goes down. Only once per match.
    for (const [ab, h] of [['kab', 'st'], ['tab', 'tk'], ['pab', 'ps'], ['sab', 'sh']] as const) {
      if (j[ab] > 999) { j[ab] -= 999; j[h]++; changes.push({ player: j.name, type: 'up', detail: h }); }
      if (j[ab] <= 0) { j[ab] += 999; j[h]--; changes.push({ player: j.name, type: 'down', detail: h }); }
    }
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
