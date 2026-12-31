// ESMS engine. Port of ESMS+ (based on ESMS, (C) 1998-2005 Eli Bendersky). GPL v2 or later.
//
// Reading and writing the game files: league.dat, tactics.dat, rosters and lineups (team sheets).
import { en } from './locales/en.ts';
import type { Locale } from './locales/locale.ts';

export const POSITIONS = ['GK', 'DF', 'DM', 'MF', 'AM', 'FW'];
export const CLASSIC_TACTICS = ['A', 'C', 'D', 'E', 'L', 'N', 'P', 'T'];
export const TACTICS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'K', 'L', 'N', 'P', 'S', 'T', 'V', 'W'];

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
export const EXTENSIONS = ['Zones', 'Set_Pieces', 'Dribbling', 'Age', 'Instructions', 'Training', 'Crowding', 'Referees', 'Heading', 'Pressing'] as const;
/** The same configuration with those additions on (all, unless some are given). */
export function extend(c: Config, which: readonly (typeof EXTENSIONS)[number][] = EXTENSIONS): Config {
  return { ...c, values: { ...c.values, ...Object.fromEntries(which.map(k => [k, '1'])) } };
}

/**
 * How much each addition matters, from 1 (hardly at all) to 5 (a lot). With 3, or without the key, each one has its usual strength.
 * The numbers multiply that strength.
 */
export const LEVELS = {
  Side_Level: [0.2, 0.6, 1, 1.4, 1.8],
  Crowding_Level: [0.33, 0.67, 1, 1.67, 2.67],
  Set_Pieces_Level: [0.2, 0.6, 1, 5, 9],
  Dribbling_Level: [0.2, 0.6, 1, 2, 3],
  Instructions_Level: [0.2, 0.6, 1, 1.4, 1.8],
  Age_Level: [0.2, 0.6, 1, 2, 3],
  Referees_Level: [0.2, 0.6, 1, 1.35, 1.7],
  Heading_Level: [0.2, 0.6, 1, 2, 3],
  Pressing_Level: [0.2, 0.6, 1, 1.5, 2],
} as const satisfies Record<string, readonly number[]>;
export type LevelName = keyof typeof LEVELS;
/** Strength of an addition at its level; levels out of range count as the nearest one. */
export const strength = (c: Config, name: LevelName) => LEVELS[name][Math.min(5, Math.max(1, num(c, name, 3))) - 1];

/** The usual value of what adjusts the additions. */
const USUAL: Record<string, number> = { ...Object.fromEntries(Object.keys(LEVELS).map(k => [k, 3])), Side_Factor: 75, Crowding_Loss: 3, Training_Points: 60 };
/** classic: ESMS+ as it was. extended: everything of version 2, at its usual strength. */
export type Mode = 'classic' | 'extended';
/** The same configuration in one of the modes. The rules of the competition and Skill_Scale, which depends on the rosters, stay as they are. */
export function withMode(c: Config, mode: Mode): Config {
  const on = mode === 'extended' ? '1' : '0', switches = [...EXTENSIONS, 'Half_Time'].map(k => [k, on]);
  return { ...c, values: { ...c.values, ...Object.fromEntries(switches), ...Object.fromEntries(Object.entries(USUAL).map(([k, v]) => [k, String(v)])) } };
}
/** The mode of a configuration; custom if only some additions are on, or not at their usual strength. Half_Time does not count: it changes nothing by itself. */
export function modeOf(c: Config): Mode | 'custom' {
  const on = EXTENSIONS.filter(k => num(c, k) !== 0).length;
  if (!on) return 'classic';
  return on === EXTENSIONS.length && Object.entries(USUAL).every(([k, v]) => num(c, k, v) === v) ? 'extended' : 'custom';
}

/**
 * How many points of the roster make one of ESMS+: 1 on its usual scale, up to 20, and 5 with Skill_Scale = 100.
 * The match is worked out in points of ESMS+, with decimals, so its formulas keep their balance and every point of the roster counts.
 */
export const skillUnit = (c: Config) => (num(c, 'Skill_Scale', 20) || 20) / 20;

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
  for (let i = 0; i < TACTICS.length; i++) {
    const vals = m[i].flat(2);
    const hasAny = vals.some(v => v !== -1), hasMissing = vals.includes(-1);
    if (CLASSIC_TACTICS.includes(TACTICS[i]) ? hasMissing : hasAny && hasMissing) throw new Error('tactics.dat is incomplete');
  }
  return m;
}

// ---------- Rosters ----------

const NUMERIC = ['st', 'tk', 'ps', 'sh', 'ag', 'kab', 'tab', 'pab', 'sab', 'gam', 'sub', 'min', 'mom', 'sav', 'con',
  'ktk', 'kps', 'sht', 'gls', 'ass', 'dp', 'inj', 'sus', 'fit'] as const;
/** Columns that are not in ESMS+: dribbling, set pieces and their abilities, after the sides where the player performs (L, C, R or several). */
const EXTRA = ['dr', 'sp', 'dab', 'spab'] as const;
/** Heading and its ability, after the others. */
const AERIAL = ['he', 'hab'] as const;
export type PlayerRecord = { name: string; age: number; nat: string } & Record<(typeof NUMERIC)[number], number>
  & { side?: string } & Partial<Record<(typeof EXTRA)[number] | (typeof AERIAL)[number], number>>;

/** Dribbling, set pieces and heading of a player whose roster does not have them. Centre-backs and centre-forwards head best. */
export const dribblingOf = (j: PlayerRecord) => j.dr ?? Math.round((j.ps + j.sh) / 2);
export const setPiecesOf = (j: PlayerRecord) => j.sp ?? j.ps;
export const headingOf = (j: PlayerRecord) => j.he ?? Math.round((j.tk + j.sh + Math.max(j.tk, j.sh)) / 3);

export function parseRoster(text: string): PlayerRecord[] {
  const js: PlayerRecord[] = [];
  for (const l of text.split(/\r?\n/).slice(2)) {
    const t = l.trim().split(/\s+/);
    if (t.length < 2) continue;
    if (![27, 32, 34].includes(t.length)) throw new Error(`Roster line with ${t.length} columns instead of 27 (or 32, or 34): ${l}`);
    const j = { name: t[0], age: Number(t[1]), nat: t[2] } as PlayerRecord;
    NUMERIC.forEach((k, i) => {
      j[k] = Number(t[i + 3]);
      if (!Number.isInteger(j[k])) throw new Error(`Non-numeric value for ${t[0]}: ${t[i + 3]}`);
    });
    if (t.length > 27) {
      if (!sidesOk(t[27])) throw new Error(`Invalid side for ${t[0]}: ${t[27]}`);
      j.side = t[27];
      [...EXTRA, ...AERIAL].slice(0, t.length - 28).forEach((k, i) => {
        const v = j[k] = Number(t[i + 28]);
        if (!Number.isInteger(v)) throw new Error(`Non-numeric value for ${t[0]}: ${t[i + 28]}`);
      });
    }
    js.push(j);
  }
  return js;
}

const HEADER = 'Name         Age Nat St Tk Ps Sh Ag KAb TAb PAb SAb Gam Sub  Min Mom Sav Con Ktk Kps Sht Gls Ass  DP Inj Sus Fit';
const EXTRA_HEADER = '  Sd Dr Sp DAb SpA', AERIAL_HEADER = ' Hd HAb';
/** Always with a space before: a skill of 100 fills its column. */
const column = (v: number, width: number) => ` ${v}`.padStart(width);
const WIDTHS = [3, 3, 3, 3, 3, 4, 4, 4, 4, 4, 4, 5, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4];

const SKILL_PAIRS = [['st', 'kab'], ['tk', 'tab'], ['ps', 'pab'], ['sh', 'sab'], ['dr', 'dab'], ['sp', 'spab'], ['he', 'hab']] as const;
/** The same roster on another scale (from 20 to 100, for instance), with what each player had progressed towards the next point. Skills stay between 1 and the top. */
export function scaleRoster(js: PlayerRecord[], from: number, to: number): PlayerRecord[] {
  return js.map(j => {
    const r = { ...j };
    for (const [h, ab] of SKILL_PAIRS) {
      const skill = j[h];
      if (skill === undefined) continue;
      const total = ((skill + (j[ab] ?? 300) / 999) * to) / from, v = Math.floor(total);
      r[h] = Math.min(to, Math.max(1, v));
      r[ab] = v > to ? 999 : v < 1 ? 1 : Math.min(999, Math.max(1, Math.round((total - v) * 999)));
    }
    return r;
  });
}

export function writeRoster(js: PlayerRecord[]): string {
  // The extra columns are only written if somebody has them, so an ESMS+ roster stays as it was.
  const aerial = js.some(j => AERIAL.some(k => j[k] !== undefined)), extra = aerial || js.some(j => j.side !== undefined || EXTRA.some(k => j[k] !== undefined));
  const rows = js.map(j => j.name.padEnd(13) + String(j.age).padStart(3) + j.nat.padStart(4)
    + NUMERIC.map((k, i) => column(j[k], WIDTHS[i])).join('')
    + (extra ? (j.side ?? 'LCR').padStart(4) + [dribblingOf(j), setPiecesOf(j)].map(v => column(v, 3)).join('') + [j.dab ?? 300, j.spab ?? 300].map(v => column(v, 4)).join('') : '')
    + (aerial ? column(headingOf(j), 3) + column(j.hab ?? 300, 4) : ''));
  const header = HEADER + (extra ? EXTRA_HEADER : '') + (aerial ? AERIAL_HEADER : '');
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
type Place = { pos: string; side?: Side; instruction?: Instruction };
/** The usual names of the positions, and what each one is for the engine: line, side and, in the wing-backs, their instruction. */
export const ROLES = {
  CB: { pos: 'DF', side: 'C' }, LB: { pos: 'DF', side: 'L' }, RB: { pos: 'DF', side: 'R' },
  LWB: { pos: 'DF', side: 'L', instruction: 'OFF' }, RWB: { pos: 'DF', side: 'R', instruction: 'OFF' },
  CDM: { pos: 'DM', side: 'C' }, CM: { pos: 'MF', side: 'C' }, LM: { pos: 'MF', side: 'L' }, RM: { pos: 'MF', side: 'R' }, CAM: { pos: 'AM', side: 'C' },
  LW: { pos: 'FW', side: 'L' }, RW: { pos: 'FW', side: 'R' }, ST: { pos: 'FW', side: 'C' },
} as const satisfies Record<string, Place>;
export type Role = keyof typeof ROLES;
const isRole = (x: string): x is Role => Object.hasOwn(ROLES, x);

/** Reads "LB", "LB:DEF", "DF", "DF:L", "DF::OFF" or "DF:L:OFF". */
export function parsePosition(text: string): Place {
  const [name, ...rest] = text.split(':'), place: Place = isRole(name) ? { ...ROLES[name] } : { pos: name };
  const [side, instruction] = isRole(name) ? [undefined, rest.join(':')] : rest;
  if (side) place.side = side as Side;
  if (instruction) place.instruction = instruction as Instruction;
  return place;
}
/** The usual name of a place, or undefined if it has none (no side, or an attacking midfielder on the left). */
export function roleOf({ pos, side, instruction }: Place): Role | undefined {
  const same = (Object.keys(ROLES) as Role[]).filter(r => ROLES[r].pos === pos && ROLES[r].side === side);
  return same.find(r => 'instruction' in ROLES[r] && ROLES[r].instruction === instruction) ?? same[0];
}
export function writePosition(p: Place): string {
  const role = roleOf(p);
  if (role) return p.instruction && !('instruction' in ROLES[role]) ? `${role}:${p.instruction}` : role;
  return p.pos + (p.side || p.instruction ? `:${p.side ?? ''}` : '') + (p.instruction ? `:${p.instruction}` : '');
}
/** Position and side in an order: "LW" or "FW:L". The side stays undefined if it is not given. */
export function splitPos(x: string): [pos: string, side?: Side] {
  const { pos, side } = parsePosition(x);
  return [pos, side];
}

export function parseLineup(text: string, benchSize = 5): Lineup {
  const n = 11 + benchSize, lines = text.split(/\r?\n/), head: string[] = [];
  let i = 0;
  while (head.length < 2 * n + 4 && i < lines.length) head.push(...lines[i++].trim().split(/\s+/).filter(Boolean));
  if (head[2 * n + 2] !== 'PK:') throw new Error(`The lineup must have 11 starters and ${benchSize} substitutes, followed by PK:`);
  const a: Lineup = { code: head[0].toLowerCase(), tactic: head[1], players: [], penaltyTaker: head[2 * n + 3], aggression: 10, orders: [] };
  for (let k = 0; k < n; k++) {
    a.players.push({ ...parsePosition(head[2 + 2 * k]), name: head[3 + 2 * k] });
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
  const js = a.players.map(j => `${writePosition(j)} ${j.name}`);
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
