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

/** Switches of what is not in ESMS+. In league.dat they are 0; without them the match is the original's. */
export const EXTENSIONS = ['Zones', 'Set_Pieces', 'Dribbling', 'Age', 'Instructions', 'Training'] as const;
/** The same configuration with those additions on (all, unless some are given). */
export function extend(c: Config, which: readonly (typeof EXTENSIONS)[number][] = EXTENSIONS): Config {
  return { ...c, values: { ...c.values, ...Object.fromEntries(which.map(k => [k, '1'])) } };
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
/** Columns that are not in ESMS+: dribbling, set pieces and their abilities, after the sides where the player performs (L, C, R or several). */
const EXTRA = ['dr', 'sp', 'dab', 'spab'] as const;
export type PlayerRecord = { name: string; age: number; nat: string } & Record<(typeof NUMERIC)[number], number>
  & { side?: string } & Partial<Record<(typeof EXTRA)[number], number>>;

/** Dribbling and set pieces of a player whose roster does not have them. */
export const dribblingOf = (j: PlayerRecord) => j.dr ?? Math.round((j.ps + j.sh) / 2);
export const setPiecesOf = (j: PlayerRecord) => j.sp ?? j.ps;

export function parseRoster(text: string): PlayerRecord[] {
  const js: PlayerRecord[] = [];
  for (const l of text.split(/\r?\n/).slice(2)) {
    const t = l.trim().split(/\s+/);
    if (t.length < 2) continue;
    if (t.length !== 27 && t.length !== 32) throw new Error(`Roster line with ${t.length} columns instead of 27 (or 32): ${l}`);
    const j = { name: t[0], age: Number(t[1]), nat: t[2] } as PlayerRecord;
    NUMERIC.forEach((k, i) => {
      j[k] = Number(t[i + 3]);
      if (!Number.isInteger(j[k])) throw new Error(`Non-numeric value for ${t[0]}: ${t[i + 3]}`);
    });
    if (t.length === 32) {
      if (!sidesOk(t[27])) throw new Error(`Invalid side for ${t[0]}: ${t[27]}`);
      j.side = t[27];
      EXTRA.forEach((k, i) => {
        const v = j[k] = Number(t[i + 28]);
        if (!Number.isInteger(v)) throw new Error(`Non-numeric value for ${t[0]}: ${t[i + 28]}`);
      });
    }
    js.push(j);
  }
  return js;
}

const HEADER = 'Name         Age Nat St Tk Ps Sh Ag KAb TAb PAb SAb Gam Sub  Min Mom Sav Con Ktk Kps Sht Gls Ass  DP Inj Sus Fit';
const EXTRA_HEADER = '  Sd Dr Sp DAb SpA';
const WIDTHS = [3, 3, 3, 3, 3, 4, 4, 4, 4, 4, 4, 5, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4];

export function writeRoster(js: PlayerRecord[]): string {
  // The extra columns are only written if somebody has them, so an ESMS+ roster stays as it was.
  const extra = js.some(j => j.side !== undefined || EXTRA.some(k => j[k] !== undefined));
  const rows = js.map(j => j.name.padEnd(13) + String(j.age).padStart(3) + j.nat.padStart(4)
    + NUMERIC.map((k, i) => String(j[k]).padStart(WIDTHS[i])).join('')
    + (extra ? (j.side ?? 'LCR').padStart(4) + [dribblingOf(j), setPiecesOf(j)].map(v => String(v).padStart(3)).join('') + [j.dab ?? 300, j.spab ?? 300].map(v => String(v).padStart(4)).join('') : ''));
  const header = HEADER + (extra ? EXTRA_HEADER : '');
  return [header, '-'.repeat(header.length), ...rows].join('\r\n') + '\r\n';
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
export type Side = 'L' | 'C' | 'R';
/** Individual instruction: attack more, defend more, move inside or move wide. */
export type Instruction = 'OFF' | 'DEF' | 'IN' | 'OUT';
export const SIDES: string[] = ['L', 'C', 'R'], INSTRUCTIONS: string[] = ['OFF', 'DEF', 'IN', 'OUT'];
const sidesOk = (s: string) => /^[LCR]{1,3}$/.test(s) && new Set(s).size === s.length;
export type Lineup = {
  code: string; tactic: string; players: { pos: string; name: string; side?: Side; instruction?: Instruction }[];
  penaltyTaker: string; aggression: number; orders: Order[];
  /** Not in ESMS+. Without a taker, the best one on the pitch does it. */
  cornerTaker?: string; freeKickTaker?: string;
  /** Man marking: one of our players follows one of theirs. */
  marking?: { marker: string; target: string };
};
/** "FW:L" is a forward on the left. Orders use it too. */
export const splitPos = (x: string): [pos: string, side?: Side] => x.split(':') as [string, Side?];

export function parseLineup(text: string, benchSize = 5): Lineup {
  const n = 11 + benchSize, lines = text.split(/\r?\n/), head: string[] = [];
  let i = 0;
  while (head.length < 2 * n + 4 && i < lines.length) head.push(...lines[i++].trim().split(/\s+/).filter(Boolean));
  if (head[2 * n + 2] !== 'PK:') throw new Error(`The lineup must have 11 starters and ${benchSize} substitutes, followed by PK:`);
  const a: Lineup = { code: head[0].toLowerCase(), tactic: head[1], players: [], penaltyTaker: head[2 * n + 3], aggression: 10, orders: [] };
  for (let k = 0; k < n; k++) {
    // POS, POS:SIDE, POS::INSTRUCTION or POS:SIDE:INSTRUCTION
    const [pos, side, instruction] = head[2 + 2 * k].split(':'), j: Lineup['players'][number] = { pos, name: head[3 + 2 * k] };
    if (side) j.side = side as Side;
    if (instruction) j.instruction = instruction as Instruction;
    a.players.push(j);
  }
  for (; i < lines.length; i++) {
    const t = lines[i].trim().split(/\s+/).filter(Boolean);
    if (!t.length) continue;
    if (t[0] === 'AGG') a.aggression = Number(t[1]);
    else if (t[0] === 'CK:') a.cornerTaker = t[1];
    else if (t[0] === 'FK:') a.freeKickTaker = t[1];
    else if (t[0] === 'MARK:') a.marking = { marker: t[1], target: t[2] };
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
  const js = a.players.map(j => `${j.pos}${j.side || j.instruction ? `:${j.side ?? ''}` : ''}${j.instruction ? `:${j.instruction}` : ''} ${j.name}`);
  return [a.code, a.tactic, '', ...js.slice(0, 11), '', ...js.slice(11), '', `PK: ${a.penaltyTaker}`, '',
    ...(a.cornerTaker ? [`CK: ${a.cornerTaker}`] : []), ...(a.freeKickTaker ? [`FK: ${a.freeKickTaker}`] : []),
    ...(a.marking ? [`MARK: ${a.marking.marker} ${a.marking.target}`] : []), `AGG ${a.aggression}`, ...a.orders.map(writeOrder)].join('\r\n') + '\r\n';
}

/** Returns the problems that prevent playing; empty if the lineup is valid. */
export function validateLineup(a: Lineup, roster: PlayerRecord[], c: Config, locale: Locale = en): string[] {
  const L = locale.lineup, e: string[] = [], n = 11 + num(c, 'Bench_Size', 5);
  const posOk = (x: string) => POSITIONS.includes(x);
  const orderPosOk = (x: string) => { const [pos, side] = splitPos(x); return posOk(pos) && (side === undefined || SIDES.includes(side)); };
  const numOk = (x: number) => Number.isInteger(x) && x >= 1 && x <= n;
  if (!TACTICS.includes(a.tactic)) e.push(L.unknownTactic(a.tactic));
  if (a.players.length !== n) e.push(L.squadSize(n - 11));
  if (a.players[0]?.pos !== 'GK') e.push(L.firstNotKeeper);
  const seen = new Set<string>();
  for (const j of a.players) {
    if (!posOk(j.pos)) e.push(L.unknownPosition(j.name, j.pos));
    if (j.side !== undefined && !SIDES.includes(j.side)) e.push(L.unknownSide(j.name, j.side));
    if (j.instruction !== undefined && (!INSTRUCTIONS.includes(j.instruction) || j.pos === 'GK')) e.push(L.instruction(j.name, j.instruction));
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
  for (const x of [a.cornerTaker, a.freeKickTaker]) if (x && !seen.has(x)) e.push(L.setPieceTaker(x));
  if (a.marking) {
    const m = a.players.find(j => j.name === a.marking!.marker);
    if (!m || !['DF', 'DM', 'MF'].includes(m.pos) || !a.marking.target) e.push(L.marking(a.marking.marker));
  }
  if (!Number.isInteger(a.aggression) || a.aggression < 1 || a.aggression > 20) e.push(L.aggression);
  const perType: Record<string, number> = {};
  for (const o of a.orders) {
    const bad = (problem: string) => e.push(L.inOrder(problem, writeOrder(o)));
    if ((perType[o.type] = (perType[o.type] ?? 0) + 1) === 201) e.push(L.tooManyOrders(o.type));
    if (o.type === 'SUB') {
      if (!numOk(Number(o.playerOut)) && !posOk(o.playerOut)) bad(L.playerOut);
      if (!numOk(o.playerIn) || o.playerIn < 12) bad(L.playerIn);
      if (!orderPosOk(o.pos)) bad(L.position);
    } else if (o.type === 'TACTIC') {
      if (!TACTICS.includes(o.tactic)) bad(L.tactic);
    } else if (o.type === 'CHANGEPOS') {
      if (!numOk(o.player)) bad(L.player);
      if (!orderPosOk(o.pos) || splitPos(o.pos)[0] === 'GK') bad(L.position);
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
