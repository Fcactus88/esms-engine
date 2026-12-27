// ESMS engine. Port of ESMS+ (based on ESMS, (C) 1998-2005 Eli Bendersky). GPL v2 or later.
//
// Reading and writing the game files: league.dat, tactics.dat, rosters and lineups (team sheets).
import { en } from './locales/en.ts';
import type { Locale } from './locales/locale.ts';

export const POSITIONS = ['GK', 'DF', 'DM', 'MF', 'AM', 'FW'];
export const TACTICS = ['A', 'C', 'D', 'E', 'L', 'N', 'P', 'T'];

// ---------- Configuration ----------

export type Config = { values: Record<string, string>; teams: Record<string, string> };

export function parseConfig(text: string): Config {
  const c: Config = { values: {}, teams: {} };
  let inTeams = false;
  for (const l of text.split(/\r?\n/)) {
    const [k, operator, v] = l.trim().split(/\s+/);
    if (k === 'Abbrevations:') inTeams = true;
    if (operator !== '=' || v === undefined) continue;
    (inTeams ? c.teams : c.values)[k] = v;
  }
  return c;
}

/** Integer from the configuration, like atoi: anything that is not a number is 0. */
export function num(c: Config, key: string, fallback = 0): number {
  const v = c.values[key];
  return v === undefined ? fallback : parseInt(v, 10) || 0;
}

// ---------- Tactics ----------

/** [own tactic][opponent's tactic][DF, MF, FW, DM, AM][tackling, passing, shooting] */
export type Multipliers = number[][][][];
const ROWS = ['DF', 'MF', 'FW', 'DM', 'AM'];

export function parseTactics(text: string): Multipliers {
  const m = TACTICS.map(() => TACTICS.map(() => ROWS.map(() => [-1, -1, -1])));
  for (const l of text.split(/\r?\n/)) {
    const r = l.match(/^\s*([A-Z])(?:vs([A-Z]))?:(\w\w)\s+\[\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*\]/);
    if (!r) continue;
    const t = TACTICS.indexOf(r[1]), f = ROWS.indexOf(r[3]), opponent = r[2] ? TACTICS.indexOf(r[2]) : 0;
    if (t < 0 || f < 0 || opponent < 0) continue;
    // The original stores them as 32-bit floats; that rounding affects the result.
    const v = [r[4], r[5], r[6]].map(x => Math.fround(Number(x)));
    if (r[2]) m[t][opponent][f] = v;
    // The general line only fills what is still empty: if a tactic is repeated, the first one wins.
    else for (const x of m[t]) x[f] = x[f].map((y, i) => (y === -1 ? v[i] : y));
  }
  if (m.flat(3).includes(-1)) throw new Error('tactics.dat is incomplete');
  return m;
}

// ---------- Rosters ----------

const NUMERIC = ['st', 'tk', 'ps', 'sh', 'ag', 'kab', 'tab', 'pab', 'sab', 'gam', 'sub', 'min', 'mom', 'sav', 'con',
  'ktk', 'kps', 'sht', 'gls', 'ass', 'dp', 'inj', 'sus', 'fit'] as const;
export type PlayerRecord = { name: string; age: number; nat: string } & Record<(typeof NUMERIC)[number], number>;

export function parseRoster(text: string): PlayerRecord[] {
  const js: PlayerRecord[] = [];
  for (const l of text.split(/\r?\n/).slice(2)) {
    const t = l.trim().split(/\s+/);
    if (t.length < 2) continue;
    if (t.length !== 27) throw new Error(`Roster line with ${t.length} columns instead of 27: ${l}`);
    const j = { name: t[0], age: Number(t[1]), nat: t[2] } as PlayerRecord;
    NUMERIC.forEach((k, i) => {
      j[k] = Number(t[i + 3]);
      if (!Number.isInteger(j[k])) throw new Error(`Non-numeric value for ${t[0]}: ${t[i + 3]}`);
    });
    js.push(j);
  }
  return js;
}

const HEADER = 'Name         Age Nat St Tk Ps Sh Ag KAb TAb PAb SAb Gam Sub  Min Mom Sav Con Ktk Kps Sht Gls Ass  DP Inj Sus Fit';
const WIDTHS = [3, 3, 3, 3, 3, 4, 4, 4, 4, 4, 4, 5, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4];

export function writeRoster(js: PlayerRecord[]): string {
  const rows = js.map(j => j.name.padEnd(13) + String(j.age).padStart(3) + j.nat.padStart(4)
    + NUMERIC.map((k, i) => String(j[k]).padStart(WIDTHS[i])).join(''));
  return [HEADER, '-'.repeat(HEADER.length), ...rows].join('\r\n') + '\r\n';
}

// ---------- Lineups ----------

export type Condition =
  | { type: 'MIN' | 'SCORE' | 'SHOTS'; operator: string; value: number }
  | { type: 'RED' | 'YELLOW' | 'INJURED'; who: string };
export type Order = { conditions: Condition[] } & (
  | { type: 'SUB'; playerOut: string; playerIn: number; pos: string }
  | { type: 'TACTIC'; tactic: string }
  | { type: 'CHANGEPOS'; player: number; pos: string }
  | { type: 'CHANGEAGG'; agg: number });
export type Lineup = {
  code: string; tactic: string; players: { pos: string; name: string }[];
  penaltyTaker: string; aggression: number; orders: Order[];
};

export function parseLineup(text: string, benchSize = 5): Lineup {
  const n = 11 + benchSize, lines = text.split(/\r?\n/), head: string[] = [];
  let i = 0;
  while (head.length < 2 * n + 4 && i < lines.length) head.push(...lines[i++].trim().split(/\s+/).filter(Boolean));
  if (head[2 * n + 2] !== 'PK:') throw new Error(`The lineup must have 11 starters and ${benchSize} substitutes, followed by PK:`);
  const a: Lineup = { code: head[0].toLowerCase(), tactic: head[1], players: [], penaltyTaker: head[2 * n + 3], aggression: 10, orders: [] };
  for (let k = 0; k < n; k++) a.players.push({ pos: head[2 + 2 * k], name: head[3 + 2 * k] });
  for (; i < lines.length; i++) {
    const t = lines[i].trim().split(/\s+/).filter(Boolean);
    if (!t.length) continue;
    if (t[0] === 'AGG') a.aggression = Number(t[1]);
    else a.orders.push(parseOrder(t));
  }
  return a;
}

const LENGTHS: Record<string, number> = { SUB: 4, TACTIC: 2, CHANGEPOS: 3, CHANGEAGG: 2 };

function parseOrder(t: string[]): Order {
  const fail = (m: string): never => { throw new Error(`Invalid order (${m}): ${t.join(' ')}`); };
  const len = LENGTHS[t[0]] ?? fail('unknown order');
  if (t[len] !== 'IF') fail('missing IF');
  const conditions: Condition[] = [];
  for (let i = len + 1; i < t.length;) {
    const type = t[i];
    if (type === 'MIN' || type === 'SCORE' || type === 'SHOTS') {
      if (!['=', '>=', '<='].includes(t[i + 1])) fail(`missing operator after ${type}`);
      const value = parseInt(t[i + 2], 10);
      if (Number.isNaN(value)) fail(`missing number after ${type}`);
      conditions.push({ type, operator: t[i + 1], value });
      i += 3;
    } else if (type === 'RED' || type === 'YELLOW' || type === 'INJURED') {
      if (!t[i + 1]) fail(`missing position after ${type}`);
      conditions.push({ type, who: t[i + 1] });
      i += 2;
    } else fail('unknown condition');
  }
  if (!conditions.length) fail('no conditions');
  switch (t[0]) {
    case 'SUB': return { type: 'SUB', playerOut: t[1], playerIn: Number(t[2]), pos: t[3], conditions };
    case 'TACTIC': return { type: 'TACTIC', tactic: t[1], conditions };
    case 'CHANGEPOS': return { type: 'CHANGEPOS', player: Number(t[1]), pos: t[2], conditions };
    default: return { type: 'CHANGEAGG', agg: Number(t[1]), conditions };
  }
}

export function writeOrder(o: Order): string {
  const head = o.type === 'SUB' ? `SUB ${o.playerOut} ${o.playerIn} ${o.pos}` : o.type === 'TACTIC' ? `TACTIC ${o.tactic}`
    : o.type === 'CHANGEPOS' ? `CHANGEPOS ${o.player} ${o.pos}` : `CHANGEAGG ${o.agg}`;
  return `${head} IF ${o.conditions.map(c => ('who' in c ? `${c.type} ${c.who}` : `${c.type} ${c.operator} ${c.value}`)).join(' ')}`;
}

export function writeLineup(a: Lineup): string {
  const js = a.players.map(j => `${j.pos} ${j.name}`);
  return [a.code, a.tactic, '', ...js.slice(0, 11), '', ...js.slice(11), '', `PK: ${a.penaltyTaker}`, '',
    `AGG ${a.aggression}`, ...a.orders.map(writeOrder)].join('\r\n') + '\r\n';
}

/** Returns the problems that prevent playing; empty if the lineup is valid. */
export function validateLineup(a: Lineup, roster: PlayerRecord[], c: Config, locale: Locale = en): string[] {
  const L = locale.lineup, e: string[] = [], n = 11 + num(c, 'Bench_Size', 5);
  const posOk = (x: string) => POSITIONS.includes(x);
  const numOk = (x: number) => Number.isInteger(x) && x >= 1 && x <= n;
  if (!TACTICS.includes(a.tactic)) e.push(L.unknownTactic(a.tactic));
  if (a.players.length !== n) e.push(L.squadSize(n - 11));
  if (a.players[0]?.pos !== 'GK') e.push(L.firstNotKeeper);
  const seen = new Set<string>();
  for (const j of a.players) {
    if (!posOk(j.pos)) e.push(L.unknownPosition(j.name, j.pos));
    if (seen.has(j.name)) e.push(L.repeated(j.name));
    seen.add(j.name);
    const f = roster.find(x => x.name === j.name);
    if (!f) e.push(L.notInRoster(j.name));
    else if (f.inj > 0) e.push(L.injured(j.name, f.inj));
    else if (f.sus > 0) e.push(L.suspended(j.name, f.sus));
  }
  const starters = a.players.slice(0, 11), count = (...ps: string[]) => starters.filter(j => ps.includes(j.pos)).length;
  const range = (line: keyof typeof L.lines, v: number, min: number, max: number) => {
    if (v < min || v > max) e.push(L.range(L.lines[line], v, min, max));
  };
  if (count('GK') !== 1) e.push(L.oneKeeper);
  range('DF', count('DF'), num(c, 'Min_DF'), num(c, 'Max_DF', 10));
  range('MF', count('DM', 'MF', 'AM'), num(c, 'Min_MF'), num(c, 'Max_MF', 10));
  range('DM', count('DM'), 0, num(c, 'Max_DM', 10));
  range('AM', count('AM'), 0, num(c, 'Max_AM', 10));
  range('FW', count('FW'), num(c, 'Min_FW'), num(c, 'Max_FW', 10));
  if (!seen.has(a.penaltyTaker)) e.push(L.penaltyTaker(a.penaltyTaker));
  if (!Number.isInteger(a.aggression) || a.aggression < 1 || a.aggression > 20) e.push(L.aggression);
  const perType: Record<string, number> = {};
  for (const o of a.orders) {
    const bad = (problem: string) => e.push(L.inOrder(problem, writeOrder(o)));
    if ((perType[o.type] = (perType[o.type] ?? 0) + 1) === 201) e.push(L.tooManyOrders(o.type));
    if (o.type === 'SUB') {
      if (!numOk(Number(o.playerOut)) && !posOk(o.playerOut)) bad(L.playerOut);
      if (!numOk(o.playerIn) || o.playerIn < 12) bad(L.playerIn);
      if (!posOk(o.pos)) bad(L.position);
    } else if (o.type === 'TACTIC') {
      if (!TACTICS.includes(o.tactic)) bad(L.tactic);
    } else if (o.type === 'CHANGEPOS') {
      if (!numOk(o.player)) bad(L.player);
      if (!posOk(o.pos) || o.pos === 'GK') bad(L.position);
    } else if (!Number.isInteger(o.agg) || o.agg < 1 || o.agg > 20) bad(L.aggression);
    if (!o.conditions.length) bad(L.noCondition);
    if (new Set(o.conditions.map(k => k.type)).size < o.conditions.length) bad(L.repeatedCondition);
    for (const k of o.conditions) {
      if ('who' in k) {
        if (!numOk(Number(k.who)) && !posOk(k.who) && !(k.who[0] === 'O' && posOk(k.who.slice(1)))) bad(L.conditionPosition);
      } else if (!Number.isInteger(k.value) || !['=', '>=', '<='].includes(k.operator)) bad(L.condition);
    }
  }
  return e;
}
