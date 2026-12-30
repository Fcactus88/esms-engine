// The laboratory: plays the same team against itself thousands of times with one thing changed, to see what that thing is worth.
// Not part of the library. How to use it, in docs/development.md.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { join } from 'node:path';
import { Worker } from 'node:worker_threads';
import {
  dribblingOf, headingOf, LEVELS, num, parseConfig, parseLineup, parsePhrases, parsePosition, parseRoster, parseTactics, playMatch, roleOf, scaleRoster, setPiecesOf, validateLineup, withMode,
  type Config, type Instruction, type MatchInput, type TeamInput,
} from '../src/index.ts';
import { DATA_DIR } from '../src/data-dir.ts';

export type Values = Record<string, string>;
/** What is changed in each team (see `change`), and with what values it is played. */
export type Case = {
  home?: string; away?: string; strictness?: number;
  /** The switches it depends on. */
  needs?: string[];
  /** Subtracts the same match with these values: for what cannot be separated from the change in the teams. */
  minus?: Values;
  /** The two sample teams as they are in their files, with their sides, ages and marking. */
  sample?: true;
};

const WIDE = 'GK RB CB CB LB CDM CM LM RM ST ST';
export const CASES: Record<string, Case> = {
  sample: { sample: true },
  normal: {},
  side: { home: 'side=swap', needs: ['Zones'] },
  crowding: { home: 'formation=GK CB CB CB CB CDM CM CM CM ST ST', needs: ['Zones', 'Crowding'], minus: { Crowding: '0' } },
  'set-pieces': { home: 'sp=18:TAKERS', away: 'sp=1:TAKERS', needs: ['Set_Pieces'] },
  dribbling: { home: 'dr=18:FW', away: 'dr=1:FW', needs: ['Dribbling'] },
  heading: { home: 'he=18:DF,FW', away: 'he=1:DF,FW', needs: ['Heading'] },
  pressing: { home: 'aggression=20', away: 'aggression=1', needs: ['Pressing'] },
  instructions: { home: 'instruction=OFF:CB; instruction=DEF:FW', needs: ['Instructions'] },
  marking: { home: 'mark=best', needs: ['Instructions'] },
  age: { home: 'age=35', needs: ['Age'] },
  lenient: { strictness: 1, needs: ['Referees'] },
  strict: { strictness: 20, needs: ['Referees'] },
};

const read = (...p: string[]) => readFileSync(join(DATA_DIR, ...p), 'utf8');
const base = parseConfig(read('league.dat')), tactics = parseTactics(read('tactics.dat')), phrases = parsePhrases(read('phrases.en.dat'));

/** "classic" or "extended" (the one by default), and any value of league.dat: "classic,Heading=1,Heading_Level=5". */
export function parseValues(text = ''): Values {
  const parts = text.split(/[\s,]+/).filter(Boolean), mode = parts[0] === 'classic' || parts[0] === 'extended' ? parts.shift() as 'classic' | 'extended' : 'extended';
  const values = withMode(base, mode).values;
  for (const p of parts) {
    const [k, v] = p.split('=');
    if (!Object.hasOwn(values, k) && !Object.hasOwn(LEVELS, k)) throw new Error(`Unknown value: ${k}`);
    if (!/^-?\d+$/.test(v ?? '')) throw new Error(`${k} needs a whole number`);
    values[k] = v;
  }
  return values;
}

const SKILLS = ['st', 'tk', 'ps', 'sh', 'dr', 'sp', 'he'] as const, OTHERS = ['ag', 'age', 'fit'] as const;
const LINES = ['GK', 'DF', 'DM', 'MF', 'AM', 'FW'];

/**
 * Changes a team as the text says: "he=18:DF,FW; tk=+2; tactic=A".
 * - Skills (st tk ps sh dr sp he, always out of 20), ag, age and fit: a number, or +n / -n. For the whole roster or, after the colon, for some
 *   starters: lines (DF), positions (CB) or TAKERS.
 * - tactic, aggression, formation=GK RB CB..., instruction=OFF:CB, order=TACTIC A IF MIN = 60.
 * - side=swap (those on the wings, on the wrong one) and mark=best (their best passer).
 */
export function change(team: TeamInput, text: string, rival: TeamInput) {
  const { lineup, roster } = team, starters = lineup.players.slice(0, 11), record = (t: TeamInput, name: string) => t.roster.find(p => p.name === name)!;
  const pick = (who: string) => starters.filter(p => who.split(',').some(w => {
    if (w === 'TAKERS') return [lineup.cornerTaker, lineup.freeKickTaker].includes(p.name);
    if (!LINES.includes(w) && parsePosition(w).pos === w) throw new Error(`Unknown position: ${w}`);
    return p.pos === w || roleOf(p) === w;
  }));
  for (const part of text.split(';').map(x => x.trim()).filter(Boolean)) {
    const at = part.indexOf('='), key = part.slice(0, at).trim(), rest = part.slice(at + 1).trim(), [value, who] = rest.split(':');
    const wrong = () => new Error(`Not understood: ${part}`);
    const chosen = who === undefined ? undefined : pick(who);
    if (chosen && !chosen.length) throw new Error(`Nobody plays there: ${part}`);
    if (([...SKILLS, ...OTHERS] as string[]).includes(key)) {
      if (!/^[+-]?\d+$/.test(value)) throw wrong();
      const k = key as (typeof SKILLS)[number] | (typeof OTHERS)[number], n = Number(value);
      for (const p of chosen?.map(p => record(team, p.name)) ?? roster) p[k] = /^[+-]/.test(value) ? Math.max(1, p[k]! + n) : n;
    } else if (key === 'tactic') lineup.tactic = value;
    else if (key === 'aggression' && /^\d+$/.test(value)) lineup.aggression = Number(value);
    else if (key === 'formation') {
      const places = value.split(/\s+/).map(parsePosition);
      if (places.length !== 11) throw wrong();
      places.forEach((place, i) => { lineup.players[i] = { name: lineup.players[i].name, ...place }; });
      starters.splice(0, 11, ...lineup.players.slice(0, 11));
    } else if (key === 'instruction' && chosen) for (const p of chosen) p.instruction = value as Instruction;
    else if (key === 'order') lineup.orders.push(...parseLineup(`${read('teams', 'ambsht.txt')}\n${rest}`).orders);
    else if (key === 'side' && value === 'swap') { for (const p of starters) if (p.side === 'L' || p.side === 'R') record(team, p.name).side = p.side === 'L' ? 'R' : 'L'; }
    else if (key === 'mark' && value === 'best') {
      const [target] = rival.lineup.players.slice(0, 11).filter(p => p.pos === 'MF' || p.pos === 'AM').sort((a, b) => record(rival, b.name).ps - record(rival, a.name).ps);
      const marker = starters.find(p => p.pos === 'DM') ?? starters.find(p => p.pos === 'MF');
      if (!marker || !target) throw wrong();
      lineup.marking = { marker: marker.name, target: target.name };
    } else throw wrong();
  }
}

const load = (code: string): TeamInput => ({ roster: parseRoster(read('teams', `${code}.txt`)), lineup: parseLineup(read('teams', `${code}sht.txt`)) });
/** The sample team with nothing special: everybody performs where they play and has the same age. */
function plain(): TeamInput {
  const team = load('amb');
  for (const p of team.roster) { p.side = 'LCR'; p.age = 25; }
  change(team, `formation=${WIDE}`, team);
  delete team.lineup.marking;
  return team;
}

/** `strength`: percentage of their skills the players of both teams have, to measure with worse ones. */
export function prepare(c: Case, values: Values, strength = 100): Omit<MatchInput, 'seed'> {
  const config: Config = { ...base, values }, home = c.sample ? load('amb') : plain(), away = c.sample ? load('sto') : plain(), top = num(config, 'Skill_Scale', 20) || 20;
  for (const { roster } of [home, away]) for (const p of roster) {
    Object.assign(p, { dr: dribblingOf(p), sp: setPiecesOf(p), he: headingOf(p) });
    for (const k of SKILLS) p[k] = Math.max(1, Math.round(p[k]! * strength / 100));
  }
  change(home, c.home ?? '', away); change(away, c.away ?? '', home);
  for (const t of [home, away]) {
    // The league may have another number of substitutes; the sample teams bring five.
    const problems = validateLineup(t.lineup, t.roster, { ...config, values: { ...values, Bench_Size: '5' } });
    if (problems.length) throw new Error(problems.join('\n'));
    if (top !== 20) t.roster = scaleRoster(t.roster, 20, top);
  }
  return { home, away, config, tactics, phrases, neutral: true, date: new Date(0), referee: c.strictness ? { name: 'Referee', strictness: c.strictness } : undefined };
}

// ---------- Playing ----------

const KEYS = ['matches', 'wins', 'draws', 'effect', 'effect2', 'goals', 'goals2', 'shots', 'fouls', 'yellows', 'reds'] as const;
/** Totals. `effect` is the home team's goals minus the away team's (less those of `minus`), and the ones ending in 2, sums of squares. */
export type Sums = Record<(typeof KEYS)[number], number>;
export type Task = { case: Case; values: Values; versus?: Values; strength?: number; from: number; count: number };
/** `change`: `now` minus `before`, match by match with the same seed. */
export type Batch = { now: Sums; before?: Sums; change?: Sums; hash: string };
const zeros = () => Object.fromEntries(KEYS.map(k => [k, 0])) as Sums;
const add = (a: Sums, b: Sums) => { for (const k of KEYS) a[k] += b[k]; };

export function play(t: Task): Batch {
  const hash = createHash('sha256');
  const player = (values: Values, hashed: boolean) => {
    const input = prepare(t.case, values, t.strength), without = t.case.minus && prepare(t.case, { ...values, ...t.case.minus }, t.strength);
    return (seed: number): Sums => {
      const r = playMatch({ ...input, seed }), [a, b] = r.teams, difference = (x: typeof r.teams) => x[0].goals - x[1].goals;
      if (hashed) hash.update(r.commentary + r.stt + JSON.stringify([r.events, r.teams]));
      const effect = difference(r.teams) - (without ? difference(playMatch({ ...without, seed }).teams) : 0), goals = a.goals + b.goals;
      return { matches: 1, wins: Number(a.goals > b.goals), draws: Number(a.goals === b.goals), effect, effect2: effect ** 2, goals, goals2: goals ** 2, shots: a.attempts + b.attempts, fouls: a.fouls + b.fouls, yellows: a.yellowCards + b.yellowCards, reds: a.redCards + b.redCards };
    };
  };
  const now = player(t.values, true), before = t.versus && player(t.versus, false), total: Batch = { now: zeros(), hash: '' };
  if (before) { total.before = zeros(); total.change = zeros(); }
  for (let i = t.from; i < t.from + t.count; i++) {
    const seed = 1 + i * 7919, x = now(seed);
    add(total.now, x);
    if (!before) continue;
    const y = before(seed), d = zeros();
    for (const k of KEYS) d[k] = x[k] - y[k];
    d.matches = 1; d.effect2 = d.effect ** 2; d.goals2 = d.goals ** 2;
    add(total.before!, y); add(total.change!, d);
  }
  total.hash = hash.digest('hex');
  return total;
}

const BATCH = 100;
/** Plays each one's matches in several threads, without taking up the whole computer. The result does not depend on how many. */
export async function run(tasks: Omit<Task, 'from' | 'count'>[], matches: number): Promise<Batch[]> {
  const queue = tasks.flatMap((t, k) => Array.from({ length: Math.ceil(matches / BATCH) }, (_, i) => ({ k, i, t: { ...t, from: i * BATCH, count: Math.min(BATCH, matches - i * BATCH) } })));
  const done: Batch[][] = tasks.map(() => []), workers: Worker[] = [];
  const work = () => new Promise<void>((resolve, reject) => {
    const w = new Worker(new URL('./worker.ts', import.meta.url));
    workers.push(w);
    let current: (typeof queue)[number];
    const next = () => { const x = queue.shift(); if (x) w.postMessage((current = x).t); else resolve(); };
    w.on('message', (b: Batch) => { done[current.k][current.i] = b; next(); });
    w.on('error', reject);
    next();
  });
  try { await Promise.all(Array.from({ length: Math.min(queue.length, Math.max(1, Math.floor(availableParallelism() / 2))) }, work)); } finally { for (const w of workers) w.terminate(); }
  return done.map(batches => {
    const total: Batch = { now: zeros(), hash: createHash('sha256').update(batches.map(b => b.hash).join()).digest('hex') };
    for (const k of ['now', 'before', 'change'] as const) for (const b of batches) if (b[k]) add(total[k] ??= zeros(), b[k]);
    return total;
  });
}

/** Mean and margin of error (95%). */
export function mean(s: Sums, key: 'effect' | 'goals'): { value: number; margin: number } {
  const value = s[key] / s.matches;
  return { value, margin: 1.96 * Math.sqrt(Math.max(0, s[`${key}2`] / s.matches - value ** 2) / s.matches) };
}
