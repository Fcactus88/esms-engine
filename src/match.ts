// ESMS engine. TypeScript port of ESMS+ 3.40, based on
// ESMS - Electronic Soccer Management Simulator, Copyright (C) 1998-2005 Eli Bendersky.
// This program is free software under the GNU GPL, version 2 or later.
//
// It follows the original step by step: the order of the random draws and of the phrases is part of the result.
// Functions keep their original name (in camelCase) so both can be compared.
import { Random } from './random.ts';
import { dribblingOf, headingOf, num, parsePosition, setPiecesOf, skillUnit, splitPos, strength, TACTICS, type Instruction, type Side, type Lineup, type Condition, type Config, type PlayerRecord, type Multipliers, type Order } from './data.ts';
import { toInt, divide, ext, atMost, multiply, multiplyH, subtract, add, addH, doubtful, type Ext } from './ext.ts';
import { validateHalfTime, type HalfTime, type HalfTimeChanges, type HalfTimeTeam } from './halftime.ts';
import { phrase, type Phrases } from './phrases.ts';

export type TeamInput = { roster: PlayerRecord[]; lineup: Lineup };
/** Strictness from 1 to 20; with 10, fouls and cards are the usual ones. */
export type Referee = { name: string; strictness: number };
export type MatchInput = {
  config: Config; tactics: Multipliers; phrases: Phrases;
  home: TeamInput; away: TeamInput;
  seed: number; neutral?: boolean;
  /** Extra time and penalties if the match is drawn. */
  extraTime?: boolean;
  /** Only with Referees. */
  referee?: Referee;
  /** What each team changes at half-time, home and away. The rest must be the same as in playFirstHalf. Needs Half_Time. */
  halfTime?: [HalfTimeChanges | undefined, HalfTimeChanges | undefined];
  date?: Date;
};

export type EventType = 'goal' | 'penalty-goal' | 'own-goal' | 'disallowed-goal' | 'missed-penalty' | 'chance' | 'tackled'
  | 'yellow' | 'red' | 'injury' | 'marking' | 'substitution' | 'tactic' | 'position' | 'half-time' | 'extra-time' | 'full-time' | 'shootout';
export type MatchEvent = {
  minute: number; type: EventType; team: 0 | 1; player?: string; other?: string; detail?: string; score: [number, number];
  /** Where the attack came from, seen by the attacking team. Only with Zones. */
  zone?: Side;
  /** A header. Only with Heading. */
  header?: true;
};
export type PlayerStats = {
  name: string; pos: string; played: number; asSub: number; minutes: number; manOfTheMatch: number; saves: number; conceded: number;
  tackles: number; keyPasses: number; shots: number; shotsOnTarget: number; goals: number; assists: number;
  yellowCards: number; redCards: number; dp: number; injured: number;
  kab: number; tab: number; pab: number; sab: number; fitness: number;
  /** Only with Dribbling and Set_Pieces. */
  dribbles?: number; dribblesWon?: number; dab?: number; spab?: number;
  /** Only with Heading: headed shots, headed goals and duels won in the air, at either end. */
  headers?: number; headedGoals?: number; headersWon?: number; hab?: number;
};
export type TeamResult = {
  code: string; name: string; goals: number; halfTimeGoals: number; attempts: number; shotsOffTarget: number; shotsOnTarget: number;
  possession: number; corners: number; yellowCards: number; redCards: number; substitutions: number; fouls: number; tackles: number; keyPasses: number;
  players: PlayerStats[];
  /** Attacks from each side, seen by the team itself. Only with Zones. */
  zones?: Record<Side, number>;
};
export type MatchResult = {
  seed: number; teams: [TeamResult, TeamResult]; shootout?: [number, number]; extraTimePlayed: boolean;
  manOfTheMatch: { name: string; team: 0 | 1 }; events: MatchEvent[];
  /** Full commentary, identical to the original's file. */
  commentary: string;
  /** Statistics in the original's .stt format. */
  stt: string;
  /** Situations where the original misbehaved or crashed; here the match goes on. */
  warnings: string[];
};

type Player = {
  pos: string; name: string; st: number; tk: number; ps: number; sh: number; ag: number; gls: number; fitness: number;
  /** 0 off, 1 playing, 2 injured on the pitch, 3 on the bench */
  active: number;
  fatigue: number; stC: Ext; tkC: Ext; psC: Ext; shC: Ext;
  minutes: number; shots: number; shotsOn: number; shotsOff: number; goals: number; saves: number; assists: number; tackles: number;
  keypasses: number; fouls: number; redcards: number; yellowcards: number; conceded: number; owngoals: number; injured: number;
  subgames: number; warned: number; mom: number; stAb: number; tkAb: number; psAb: number; shAb: number;
  age: number; likes: string; side: Side; instruction?: Instruction; dr: number; sp: number;
  dribbles: number; dribblesWon: number; deliveries: number; drAb: number; spAb: number;
  he: number; headers: number; headedGoals: number; headersWon: number; hdAb: number;
  goalmin: number[]; goalpen: boolean[]; ogmin: number[]; yelmin: number; redmin: number; injmin: number;
};
type Counts = Record<string, number>;
type Cond = { o: Order; cs: Condition[]; out: number };
type Team = {
  name: string; fullname: string; tactic: string; manager: string; player: Player[]; penaltyTaker: number; currentGk: number;
  teamagg: number; aggression: number; tackling: number; passing: number; shooting: number; shotProb: number;
  score: number; htscore: number; shotsOn: number; shotsOff: number; corners: number; yelcards: number; redcards: number; injuries: number;
  passes: number; tackles: number; substitutions: number; finalfouls: number; posMin: number;
  red: Counts; yel: Counts; inj: Counts; rednum: number; yelnum: number; injnum: number;
  cornerTaker: number; freeKickTaker: number; marker: number; target: string; markTold: boolean; zones: number[];
  /** How aggressively they play: 0 is usual, -0.2 a fifth less. Only with Pressing. */
  press: number;
  /** Orders by type: SUB, TACTIC, CHANGEPOS, CHANGEAGG */
  cond: Cond[][];
};

const ZERO = ext(0), ONE = ext(1), TEN = ext(10), HUNDRED = ext(100), MINUS_ONE = ext(-1);
const REF = 'The Referee', LINE = '-'.repeat(91);
const POS8 = ['GK', 'DF', 'DM', 'MF', 'AM', 'WB', 'SK', 'FW'];
const ROW: Record<string, number> = { DF: 0, MF: 1, FW: 2, DM: 3, AM: 4 };
/** Substitutes who can cover for an injured player in a different position. */
const RELATED: Record<string, string[]> = { MF: ['DM', 'AM'], DM: ['MF', 'AM'], AM: ['DM', 'MF'] };
const ORDER_INDEX = { SUB: 0, TACTIC: 1, CHANGEPOS: 2, CHANGEAGG: 3 };

const p = (v: string | number, n: number) => String(v).padStart(n);
const pd = (v: string | number, n: number) => String(v).padEnd(n);
const emptyCounts = (): Counts => ({ GK: 0, DF: 0, DM: 0, MF: 0, AM: 0, WB: 0, SK: 0, FW: 0 });

const hundredths: Ext[] = [];
/** cut_float: truncates to two decimals. */
function cutFloat(x: number): Ext {
  const n = doubtful(x * 100) ? toInt(multiply(ext(x), HUNDRED)) : Math.trunc(x * 100);
  return (hundredths[n] ??= divide(ext(n), HUNDRED));
}

/** cutFloat(multiply(ext(x), ext(y)).h) */
function cutProduct(x: number, y: number): Ext {
  const v = x * y * 100;
  return doubtful(v) ? cutFloat(multiply(ext(x), ext(y)).h) : (hundredths[Math.trunc(v)] ??= divide(ext(Math.trunc(v)), HUNDRED));
}

/** 0.996 to the power of n by repeated multiplication, like the original's library. */
function power(n: number): Ext {
  let x = ext(0.996), k = Math.abs(n), r = k & 1 ? x : ONE;
  while ((k >>= 1)) { x = multiply(x, x); if (k & 1) r = multiply(r, x); }
  return n < 0 ? divide(ONE, r) : r;
}
const MINUTE = power(1), HALF_TIME = power(-15), BEFORE_EXTRA_TIME = power(-10);

function emptyPlayer(): Player {
  return {
    pos: '', name: '', st: 0, tk: 0, ps: 0, sh: 0, ag: 0, gls: 0, fitness: 0, active: 0, fatigue: 0, stC: ZERO, tkC: ZERO, psC: ZERO, shC: ZERO,
    minutes: 0, shots: 0, shotsOn: 0, shotsOff: 0, goals: 0, saves: 0, assists: 0, tackles: 0, keypasses: 0, fouls: 0, redcards: 0,
    yellowcards: 0, conceded: 0, owngoals: 0, injured: 0, subgames: 0, warned: 0, mom: 0, stAb: 0, tkAb: 0, psAb: 0, shAb: 0,
    age: 0, likes: 'LCR', side: 'C', dr: 1, sp: 1, dribbles: 0, dribblesWon: 0, deliveries: 0, drAb: 0, spAb: 0,
    he: 1, headers: 0, headedGoals: 0, headersWon: 0, hdAb: 0,
    goalmin: [], goalpen: [], ogmin: [], yelmin: 0, redmin: 0, injmin: 0,
  };
}

// ---------- Additions to ESMS+ ----------
// Each one has its own switch in league.dat. With the switches off nothing here runs and the match is the original's.

/** How a player spreads over the left, the centre and the right. */
const SPREAD: Record<Side, number[]> = { L: [0.75, 0.25, 0], C: [0.2, 0.6, 0.2], R: [0, 0.25, 0.75] };
const INSIDE: Record<Side, number[]> = { L: [0.45, 0.55, 0], C: [0.1, 0.8, 0.1], R: [0, 0.55, 0.45] };
const WIDE: Record<Side, number[]> = { L: [0.9, 0.1, 0], C: [0.35, 0.3, 0.35], R: [0, 0.1, 0.9] };
/** Tuned so that goals, shots and tackles stay as in ESMS+ (see the balance test). */
const ZONE_BASE = 0.97, COVER = 0.8, PREDICTABLE = 1;
/** Lines where players get in each other's way. */
const LINE_OF: Record<string, number> = { DF: 0, DM: 1, MF: 1, AM: 1, FW: 2 };
/** Plays in the middle: a central player who does not go wide, or a wide one who comes inside. */
const isCentral = (j: Player) => (j.side === 'C' ? j.instruction !== 'OUT' : j.instruction === 'IN');
/** Set pieces of a good taker: the level moves the others away from here. */
const TAKER = 16;
/** How often a pass is a cross to be headed: from the wings, through the middle and, without Zones, on average. Also corners. Out of 10000. */
const CROSS = { wing: 3000, centre: 700, any: 1600, corner: 7500 };
/** Shooting that a header is worth when nobody has the edge in the air. */
const HEADER = 13;
/** Who goes up for a cross in open play, attacking and defending. */
const JUMPS: Record<string, [number, number]> = { DF: [0.3, 4], DM: [0.7, 2], MF: [1.3, 1], AM: [2, 0.5], FW: [4, 0.3] };
/** With Pressing: what a team as aggressive as usual has per player, how much more it cuts for each point above and how much more it tires in a minute. */
const USUAL_AGGRESSION = 25, PRESSING = 1.1, PRESSING_TIRES = 0.0008;
const ZONE_NAMES: Side[] = ['L', 'C', 'R'];
const clamp = (x: number, min: number, max: number) => Math.min(max, Math.max(min, x));
/** A factor moved away from 1 (or towards it) as many times as the level says. */
const scaled = (factor: number, k: number) => (k === 1 ? factor : Math.max(0, 1 - (1 - factor) * k));

/** Plays the whole match. */
export const playMatch = (input: MatchInput): MatchResult => simulate(input, false) as MatchResult;
/**
 * Plays only up to half-time. The match goes on with playMatch, with the same data and seed and the changes in `halfTime`:
 * it plays the same first half again and then the second one. Needs Half_Time.
 */
export const playFirstHalf = (input: Omit<MatchInput, 'halfTime'>): HalfTime => simulate(input, true) as HalfTime;

function simulate(input: MatchInput, firstHalf: boolean): MatchResult | HalfTime {
  const { config, phrases } = input;
  const rng = new Random(input.seed), random = (n: number) => rng.random(n), randomp = (n: number) => rng.randomp(n);
  const N = 11 + num(config, 'Bench_Size', 5), numSubs = num(config, 'Num_Substitutions', 3);
  const fitnessOn = num(config, 'Fitness') !== 0;
  const ttactic = Math.min(100, Math.max(50, num(config, 'T_Tactic', 100))), tFactor = divide(ext(ttactic), HUNDRED);
  const homeBonus = input.neutral ? 0 : num(config, 'Home_Bonus'), maxChance = num(config, 'Max_Chance', 100) * 100;
  const lim = {
    minDf: num(config, 'Min_DF'), maxDf: num(config, 'Max_DF', 10), minMf: num(config, 'Min_MF'), maxMf: num(config, 'Max_MF', 10),
    minFw: num(config, 'Min_FW'), maxFw: num(config, 'Max_FW', 10), maxDm: num(config, 'Max_DM', 10), maxAm: num(config, 'Max_AM', 10),
  };

  /** Skills are used in points of ESMS+, whatever the scale of the roster. */
  const unit = skillUnit(config);
  if ((firstHalf || input.halfTime) && !num(config, 'Half_Time')) throw new Error('Half_Time is off');
  // Before playing, so that an order or a change at half-time cannot stop the match halfway. An older tactics.dat may lack the newer tactics.
  [input.home, input.away].forEach(({ lineup }, a) => {
    for (const t of [lineup.tactic, ...lineup.orders.map(o => (o.type === 'TACTIC' ? o.tactic : undefined)), input.halfTime?.[a]?.tactic]) {
      if (t !== undefined && input.tactics[TACTICS.indexOf(t)]?.[0][0][0] === -1) throw new Error(`${lineup.code}: tactic ${t} is not defined in tactics.dat`);
    }
  });
  const pressingOn = num(config, 'Pressing') !== 0, pressingK = strength(config, 'Pressing_Level');
  const zonesOn = num(config, 'Zones') !== 0, setPiecesOn = num(config, 'Set_Pieces') !== 0, dribblingOn = num(config, 'Dribbling') !== 0, headingOn = num(config, 'Heading') !== 0;
  const ageOn = num(config, 'Age') !== 0, instructionsOn = num(config, 'Instructions') !== 0;
  const sideFactor = scaled(num(config, 'Side_Factor', 75) / 100, strength(config, 'Side_Level')), tiring = 0.0002 * strength(config, 'Age_Level');
  const setPieceK = strength(config, 'Set_Pieces_Level'), dribblingK = strength(config, 'Dribbling_Level'), instructionK = strength(config, 'Instructions_Level'), headingK = strength(config, 'Heading_Level');
  /** Set pieces as they count at this level: further from an average taker, or closer. */
  const setPiece = (j: Player) => (setPieceK === 1 ? j.sp : TAKER + (j.sp - TAKER) * setPieceK);
  /** IN and OUT move the player as much as the level says. */
  const spread = (j: Player) => {
    const usual = SPREAD[j.side], moved = j.instruction === 'IN' ? INSIDE[j.side] : j.instruction === 'OUT' ? WIDE[j.side] : usual;
    return moved === usual || instructionK === 1 ? moved : usual.map((x, z) => clamp(x + (moved[z] - x) * instructionK, 0, 1));
  };
  /** What each central player loses for every one beyond the second in their line. Without Zones there is no centre. */
  const crowdLoss = zonesOn && num(config, 'Crowding') !== 0 ? (num(config, 'Crowding_Loss', 3) / 100) * strength(config, 'Crowding_Level') : 0;
  const referee = num(config, 'Referees') !== 0 ? input.referee : undefined, strictness = (clamp(referee?.strictness ?? 10, 1, 20) - 10) * strength(config, 'Referees_Level');
  /** A strict referee whistles a bit more and books a lot more. */
  const whistle = 1 + strictness * 0.015, severity = Math.max(0.05, 1 + strictness * 0.06);
  /** The attack being played: its zone and how much easier (< 1) or harder it is to cut. */
  let attack: { zone: number; cut: number } | undefined;
  /** The shot being played is a header. */
  let headed = false;

  const comm: string[] = [], events: MatchEvent[] = [], warnings: string[] = [];
  const out = (s: string) => { comm.push(s); };
  const team = [buildTeam(input.home), buildTeam(input.away)];
  const tact: number[][][] = [[], []];
  const ar: Ext[] = [];
  /** The same running totals, worked out with doubles. */
  const near = new Float64Array(26);
  /** Aggression of each team, by sum of its players and team value: it hardly ever changes. */
  const aggressions = new Map<number, number>();
  let minute = 0, strMin = '', halft = 0, stadium = '';

  function buildTeam(e: TeamInput): Team {
    const a = e.lineup, player = [emptyPlayer()];
    for (const s of a.players) {
      const f = e.roster.find(x => x.name === s.name);
      if (!f) throw new Error(`${s.name} is not in the roster of ${a.code}`);
      let fatigue = fitnessOn ? divide(ext(f.fit), HUNDRED).h : 1;
      if (a.tactic === 'T') fatigue = multiply(ext(fatigue), tFactor).h;
      player.push({
        ...emptyPlayer(), pos: s.pos, name: s.name, st: f.st / unit, tk: f.tk / unit, ps: f.ps / unit, sh: f.sh / unit, ag: f.ag, gls: f.gls, fitness: f.fit,
        age: f.age, likes: f.side ?? 'LCR', side: s.side ?? 'C', instruction: s.instruction, dr: dribblingOf(f) / unit, sp: setPiecesOf(f) / unit, he: headingOf(f) / unit,
        active: player.length <= 11 ? 1 : 3, fatigue,
      });
    }
    if (player.length !== N + 1) throw new Error(`${a.code}: ${N} players are needed`);
    const penaltyTaker = a.players.findIndex(j => j.name === a.penaltyTaker) + 1;
    if (!penaltyTaker) throw new Error(`${a.code}: the penalty taker is not in the lineup`);
    // The original uses slot 20 as a dummy goalkeeper while it decides who replaces the one sent off.
    while (player.length < 26) player.push(emptyPlayer());
    const cond: Cond[][] = [[], [], [], []];
    for (const o of a.orders) {
      // If an order repeats a condition type, the original only keeps the last one.
      const cs = [...new Map(o.conditions.map(c => [c.type, c])).values()];
      // The original stores positions in 3 characters: ODF, OMF... overwrite the next condition and the order is misread.
      const positional = cs.filter(c => 'who' in c);
      if (positional.length > 1 && positional.some(c => 'who' in c && c.who.length > 2)) warnings.push(`order of ${a.code} misread by the original: ${o.type}`);
      cond[ORDER_INDEX[o.type]].push({ o, cs, out: o.type === 'SUB' ? parseInt(o.playerOut, 10) || 0 : 0 });
    }
    return {
      name: a.code, fullname: (config.teams[a.code] ?? a.code).replaceAll('_', ' '), tactic: a.tactic, manager: '', player,
      penaltyTaker, currentGk: 1, teamagg: a.aggression, aggression: 0, tackling: 0, passing: 0, shooting: 0, shotProb: 0,
      score: 0, htscore: 0, shotsOn: 0, shotsOff: 0, corners: 0, yelcards: 0, redcards: 0, injuries: 0, passes: 0, tackles: 0,
      substitutions: 0, finalfouls: 0, posMin: 0, red: emptyCounts(), yel: emptyCounts(), inj: emptyCounts(), rednum: 0, yelnum: 0, injnum: 0, cond,
      cornerTaker: a.players.findIndex(j => j.name === a.cornerTaker) + 1, freeKickTaker: a.players.findIndex(j => j.name === a.freeKickTaker) + 1,
      marker: a.players.findIndex(j => j.name === a.marking?.marker) + 1, target: a.marking?.target ?? '', markTold: false, zones: [0, 0, 0], press: 0,
    };
  }

  const gk = (a: number) => team[a].player[team[a].currentGk];

  // ---------- Commentary ----------

  /** Commentary: picks a phrase and fills it in. */
  const com = (ev: string, ...args: (string | number)[]) => phrase(phrases, rng, ev, args, () => warnings.push(`min ${minute}: the original crashes here because of a malformed phrase (${ev})`));
  /** Commentary + parse_com, then prints it. */
  const say = (a: number, ev: string, ...args: (string | number)[]) => out(parseCom(com(ev, ...args), a));
  const printScore = (ending = ' ...') => out(`\n          ...  ${team[0].fullname} ${team[0].score}-${team[1].score} ${team[1].fullname}${ending}`);

  /** Replaces the marks (<t1>, <ref>...) and rearranges the spaces. */
  function parseCom(line: string, a: number): string {
    const w = line.split(/[ \t\n\v\f\r]+/).filter(Boolean).slice(0, 100);
    if (!w.length) return line;
    const b = 1 - a;
    const val: Record<string, string> = {
      t1: team[a].fullname, t2: team[b].fullname, venue: stadium, ref: referee?.name ?? REF, m1: team[a].manager, m2: team[b].manager, g1: gk(a).name, g2: gk(b).name,
    };
    let r = '';
    w.forEach((x, i) => {
      const m = x.match(/^<(t1|t2|venue|ref|m1|m2|g1|g2)>('s|!)?$/);
      if (m && !(m[2] && ['t1', 't2', 'venue'].includes(m[1]))) x = val[m[1]] + (m[2] ?? '');
      if (i === 0) r = x === '...' ? '\n          ...  ' : `\n${x} `;
      else if (i === 1) r += (parseInt(x, 10) || 0) > 0 ? pd(x, 3) : `${x} `;
      else r += x === '...' ? '\n          ...  ' : `${x} `;
    });
    return r;
  }

  /** AddGoalToReport: same minute adjustment as the original. */
  function addEvent(type: EventType, teamIndex: number, player?: string, other?: string, detail?: string) {
    const cap = [45, 90, 105][halft];
    const s: MatchEvent = { minute: cap && minute > cap ? cap : minute, type, team: teamIndex as 0 | 1, score: [team[0].score, team[1].score] };
    if (player) s.player = player;
    if (other) s.other = other;
    if (detail) s.detail = detail;
    if (attack && zonesOn && ['goal', 'disallowed-goal', 'chance', 'tackled'].includes(type)) s.zone = ZONE_NAMES[attack.zone];
    if (headed) s.header = true;
    events.push(s);
  }

  // ---------- Team strength ----------

  function setLoadedTactics() {
    for (let a = 0; a <= 1; a++) tact[a] = input.tactics[TACTICS.indexOf(team[a].tactic)][TACTICS.indexOf(team[1 - a].tactic)];
  }

  /**
   * OFF and DEF: a quarter (at the usual level) of what the player does at one end is given up for the other, where it is worth what they are worth.
   * It pays with a full-back who passes well, and not with one who does not.
   */
  function instructed(j: Player) {
    const pass = j.psC.h, shot = j.shC.h, tackling = j.tkC.h, part = 0.25 * instructionK;
    if (j.instruction === 'OFF') {
      const given = tackling * part;
      j.tkC = cutFloat(tackling - given);
      j.psC = cutFloat(pass + (given * j.ps) / 10);
      j.shC = cutFloat(shot + (given * j.sh) / 10);
    } else if (j.instruction === 'DEF') {
      j.tkC = cutFloat(tackling + (((2 * pass + shot) / (3 / part)) * j.tk) / 11);
      j.psC = cutFloat(pass * (1 - part));
      j.shC = cutFloat(shot * (1 - part));
    }
  }
  /** What playing out of side, crowding the middle and man marking do to a contribution; undefined if nothing applies. */
  function adjustment(a: number, b: number, marked: (Mark | undefined)[], central: number[]): number[] | undefined {
    const j = team[a].player[b];
    let f: number[] | undefined;
    const by = (...k: number[]) => { f = (f ?? [1, 1, 1]).map((x, i) => x * k[i]); };
    if (zonesOn && !j.likes.includes(j.side)) by(sideFactor, sideFactor, sideFactor);
    const crowd = central[LINE_OF[j.pos]] - 2;
    if (crowd > 0 && isCentral(j)) { const k = Math.max(0.5, 1 - crowdLoss * crowd); by(k, k, k); }
    if (!instructionsOn) return f;
    const mine = marked[a], theirs = marked[1 - a];
    if (mine?.marker === b) by(mine.cost, mine.cost, mine.cost);
    if (theirs && theirs.target === b) by(1, 1 - theirs.effect, 1 - theirs.effect);
    return f;
  }
  type Mark = { marker: number; target: number; cost: number; effect: number };
  /** Man marking: the marker gives up a fifth of their game, more if the target is on the other side; if there is nobody to mark, a tenth. */
  function marking(a: number): Mark | undefined {
    const t = team[a], r = team[1 - a], m = t.player[t.marker];
    if (!instructionsOn || !t.marker || m.active !== 1 || !['DF', 'DM', 'MF'].includes(m.pos)) return undefined;
    const target = r.player.findIndex(j => j.name === t.target && j.active === 1 && ['MF', 'AM', 'FW'].includes(j.pos));
    if (target < 1 || minute < 5) return { marker: t.marker, target: 0, cost: scaled(0.9, instructionK), effect: 0 };
    const j = r.player[target], x = ZONE_NAMES.indexOf(m.side), y = 2 - ZONE_NAMES.indexOf(j.side);
    if (!t.markTold) {
      t.markTold = true;
      say(a, 'MARKING', strMin, t.name, m.name, j.name);
      addEvent('marking', a, m.name, j.name);
    }
    const effect = Math.min(0.95, clamp(0.45 + (m.tk * m.fatigue - Math.max(j.ps, j.sh) * j.fatigue) * 0.015, 0.15, 0.7) * instructionK);
    return { marker: t.marker, target, cost: scaled(x === y ? 0.78 : 0.68, instructionK), effect };
  }

  /** Attack and defence of a team in each zone. */
  function zoneStrength(a: number) {
    const attacking = [0, 0, 0], defending = [0, 0, 0];
    for (let b = 2; b <= N; b++) {
      const j = team[a].player[b];
      if (j.active !== 1 || j.pos === 'GK') continue;
      spread(j).forEach((w, z) => { attacking[z] += w * (j.psC.h * 2 + j.shC.h); defending[z] += w * j.tkC.h; });
    }
    const share = (xs: number[]) => { const s = xs.reduce((x, y) => x + y, 0); return xs.map(x => (s ? x / s : 1 / 3)); };
    return { attacking: share(attacking), defending: share(defending) };
  }
  /**
   * Draws the zone of an attack. How many chances there are is decided before, with the whole team; the zone only decides how hard this one is.
   * Teams attack more where they are strong and the rival leaves room, and an attack that always comes from the same place is easier to read.
   */
  function openAttack(a: number) {
    const mine = zoneStrength(a).attacking, theirs = zoneStrength(1 - a).defending.reverse();
    // 1 if a third of their defence is there; less, if they leave room.
    const cover = theirs.map(x => clamp(x * 3, 0.25, 2)), weight = mine.map((x, z) => x / cover[z]);
    let v = (random(10000) / 10000) * weight.reduce((x, y) => x + y, 0), zone = 0;
    while (zone < 2 && (v -= weight[zone]) >= 0) zone++;
    const concentration = mine.reduce((x, y) => x + y * y, 0) - 1 / 3;
    attack = { zone, cut: ZONE_BASE * cover[zone] ** COVER * (1 + PREDICTABLE * concentration) };
    team[a].zones[zone]++;
  }
  /** Players of the zone take part more. */
  const takesPart = (j: Player) => 0.3 + 2.1 * spread(j)[attack!.zone];
  /** For the defending team the zone is the opposite one. */
  const defends = (j: Player) => 0.3 + 2.1 * spread(j)[2 - attack!.zone];
  const partOf = (j: Player, c: 'shC' | 'psC' | 'tkC') => (c === 'tkC' ? defends(j) : takesPart(j));
  const share = (j: Player, c: 'shC' | 'psC' | 'tkC') => ext(partOf(j, c));

  function updatePlayerStats() {
    const marks = instructionsOn ? [marking(0), marking(1)] : [];
    for (let a = 0; a <= 1; a++) {
      const t = team[a];
      let ag = 0;
      for (let i = 1; i <= N; i++) if (t.player[i].active === 1) ag += t.player[i].ag;
      const key = ag * 1000 + t.teamagg;
      let aggression = aggressions.get(key);
      if (aggression === undefined) aggressions.set(key, aggression = Math.trunc(add(multiply(ext(ag), ext(0.75)), multiply(multiply(ext(0.025), ext(t.teamagg)), ext(ag))).h));
      t.aggression = aggression;
      if (pressingOn) t.press = clamp(aggression / (USUAL_AGGRESSION * t.player.reduce((n, j) => n + (j.active === 1 ? 1 : 0), 0) || 1) - 1, -1, 1.5) * pressingK;
      const central = [0, 0, 0];
      if (crowdLoss) for (let b = 2; b <= N; b++) if (t.player[b].active === 1 && b !== t.currentGk && isCentral(t.player[b])) central[LINE_OF[t.player[b].pos]]++;
      let tk = 0, ps = 0, sh = 0;
      for (let b = 1; b <= N; b++) {
        const j = t.player[b];
        if (j.active !== 1) {
          j.stC = j.tkC = j.psC = j.shC = ZERO;
          continue;
        }
        if (t.currentGk === b) j.stC = t.tactic === 'T' ? multiply(ext(j.st), tFactor) : ext(j.st);
        else {
          const line = tact[a][ROW[j.pos]], x = line && adjustment(a, b, marks, central), m = x ? line.map((y, i) => y * x[i]) : line;
          if (m) {
            j.tkC = cutProduct(m[0] * j.tk, j.fatigue);
            j.psC = cutProduct(m[1] * j.ps, j.fatigue);
            j.shC = cutProduct(m[2] * j.sh, j.fatigue);
            if (instructionsOn && j.instruction) instructed(j);
          }
        }
        tk = addH(tk, j.tkC);
        ps = addH(ps, j.psC);
        sh = addH(sh, j.shC);
      }
      t.tackling = tk; t.passing = ps; t.shooting = sh;
    }
    shotprobCalculate(0);
    shotprobCalculate(1);
  }

  function shotprobCalculate(a: number) {
    const t = team[a], bonus = a === 0 ? homeBonus : 0;
    // Only its integer part is used.
    const y = (t.shooting / 3.1 + (t.passing * 2) / 3.1) / (team[1 - a].tackling + 1), w = 1.65 * (t.aggression / 50 + 800 * y * y) + 250 + bonus;
    if (!doubtful(w)) { t.shotProb = Math.min(w, maxChance); return; }
    const x = ext(divide(add(multiply(ext(1 / 3.1), ext(t.shooting)), multiply(ext(2 / 3.1), ext(t.passing))), add(ext(team[1 - a].tackling), ONE)).h);
    let v = multiply(ext(1.65), add(ext(t.aggression / 50), multiply(ext(800), multiply(x, x)))).h + 250;
    if (bonus) v += bonus;
    t.shotProb = Math.min(v, maxChance);
  }

  function increasePlayerFatigue(factor: Ext) {
    for (const t of team) for (let b = 2; b <= N; b++) {
      const j = t.player[b];
      if (j.active !== 1) continue;
      j.fatigue = Math.min(1, multiplyH(j.fatigue, factor));
      // From 30 on, each year tires a little more.
      if (ageOn && factor === MINUTE && j.age > 29) j.fatigue *= 1 - tiring * Math.min(10, j.age - 29);
      if (pressingOn && factor === MINUTE) j.fatigue = Math.min(1, j.fatigue * (1 - PRESSING_TIRES * t.press));
    }
  }

  function posessionCount() {
    const [x, y] = team, ratio = (u: Team, v: Team) => toInt(divide(multiply(ext(u.passing), ext(50)), ext(v.tackling)));
    const ap = ratio(x, y), bp = ratio(y, x);
    if (randomp(bp ? Math.min(6500, Math.trunc((5000 * ap) / bp)) : 6500)) x.posMin++;
    else y.posMin++;
  }

  function minuteCount() {
    for (const t of team) for (let i = 1; i <= N; i++) if (t.player[i].active === 1) t.player[i].minutes++;
  }

  // ---------- Drawing players ----------

  /** First player whose running total exceeds the value. If there is none, the original read out of bounds. */
  function pick(a: number, from: number, value: number): number {
    for (let k = from; k <= N; k++) if (!atMost(ar[k], value)) return k;
    warnings.push(`min ${minute}: player draw out of range`);
    for (let k = N; k >= from; k--) if (team[a].player[k].active === 1 && k !== team[a].currentGk) return k;
    return 1;
  }

  /**
   * Draws from the running totals. `total` is the size of the draw and `exact` fills `ar` and returns it, for the doubtful cases;
   * otherwise the totals in `near` decide the same.
   */
  function draw(a: number, total: number, exact: () => number): number {
    const sure = !doubtful(total), value = random(sure ? Math.trunc(total) : exact());
    if (sure) {
      let k = 2;
      while (k <= N && near[k] < value - 1e-6) k++;
      if (k <= N && near[k] > value + 1e-6) return k;
      exact();
    }
    return pick(a, 2, value);
  }

  /** who_shot, who_assisted and who_tackled. For tackles the original accumulates in double precision. */
  function drawPlayer(a: number, c: 'shC' | 'psC' | 'tkC'): number {
    const js = team[a].player, zoned = attack !== undefined && zonesOn;
    let sum = 0;
    for (let k = 2; k <= N; k++) near[k] = sum += js[k][c].h * 10 * (zoned ? partOf(js[k], c) : 1);
    const total = zoned ? Math.max(1.5, sum) : c === 'shC' ? sum + 1 : (c === 'psC' ? team[a].passing : team[a].tackling) * 10;
    return draw(a, total, () => fillPlayers(a, c));
  }
  function fillPlayers(a: number, c: 'shC' | 'psC' | 'tkC'): number {
    let temp = ZERO;
    for (let k = 2; k <= N; k++) {
      const j = team[a].player[k];
      temp = add(temp, multiply(attack && zonesOn ? multiply(j[c], share(j, c)) : j[c], TEN));
      if (c === 'tkC') temp = ext(temp.h);
      ar[k] = temp;
    }
    if (attack && zonesOn) return Math.max(1, toInt(temp));
    const total = c === 'shC' ? add(temp, ONE) : multiply(ext(c === 'psC' ? team[a].passing : team[a].tackling), TEN);
    return toInt(total);
  }
  const whoShot = (a: number) => drawPlayer(a, 'shC'), whoAssisted = (a: number) => drawPlayer(a, 'psC'), whoTackled = (a: number) => drawPlayer(a, 'tkC');

  /** who_shot_b, who_assisted_b and who_tackled_b */
  function drawPlayerB(a: number, c: 'shC' | 'psC' | 'tkC', h: 'sh' | 'ps' | 'tk', weight: Ext): number {
    const js = team[a].player, zoned = attack !== undefined && zonesOn;
    let sum = 0;
    for (let k = 2; k <= N; k++) {
      const j = js[k];
      near[k] = j.active !== 1 || j.pos === 'GK' ? -1 : (sum += (j[c].h * weight.h + j[h]) * (zoned ? partOf(j, c) : 1));
    }
    return draw(a, sum + 1, () => fillPlayersB(a, c, h, weight));
  }
  function fillPlayersB(a: number, c: 'shC' | 'psC' | 'tkC', h: 'sh' | 'ps' | 'tk', weight: Ext): number {
    let temp = ZERO;
    for (let k = 2; k <= N; k++) {
      const j = team[a].player[k];
      if (j.active !== 1 || j.pos === 'GK') { ar[k] = MINUS_ONE; continue; }
      const value = add(multiply(j[c], weight), ext(j[h]));
      temp = add(temp, attack && zonesOn ? multiply(value, share(j, c)) : value);
      if (c === 'tkC') temp = ext(temp.h);
      ar[k] = temp;
    }
    return toInt(add(temp, ONE));
  }
  const P25 = ext(2.5), P24 = ext(2.4);
  function whoShotB(a: number) {
    condition(minute); // the original runs the orders here
    return drawPlayerB(a, 'shC', 'sh', P25);
  }
  const whoAssistedB = (a: number) => drawPlayerB(a, 'psC', 'ps', P24), whoTackledB = (a: number) => drawPlayerB(a, 'tkC', 'tk', P25);

  function whoFouled(a: number): number {
    let temp = 0;
    for (let k = 1; k <= N; k++) {
      const j = team[a].player[k];
      if (j.active === 1) temp += j.ag * (k === team[a].currentGk ? 2 : 10);
      ar[k] = ext(temp);
    }
    return pick(a, 1, random(temp + 1));
  }

  // ---------- Chances ----------

  /** Chance of the defence cutting the play: k * tackling*3 / (passing*2 + shooting) */
  function cutChance(a: number, k: number): number {
    const t = team[a], denominator = add(add(ext(t.passing), ext(t.passing)), ext(t.shooting));
    const x = multiply(divide(multiply(ext(team[1 - a].tackling), ext(3)), denominator), ext(k));
    return attack ? Math.trunc(x.h * attack.cut) : toInt(x);
  }
  function tackleShot(a: number): boolean {
    const press = team[1 - a].press;
    if (!randomp(press ? Math.trunc(cutChance(a, 3700) * (1 + PRESSING * press)) : cutChance(a, 3700))) return false;
    team[1 - a].tackles++;
    return true;
  }
  function ifOntarget(a: number, b: number, skill = team[a].player[b].sh): boolean {
    const j = team[a].player[b];
    return randomp(toInt(add(multiply(ext(5350 + skill * 50), ext(j.fatigue)), ONE)));
  }
  function ifGoal(a: number, b: number, skill = team[a].player[b].sh): boolean {
    const j = team[a].player[b];
    const x = add(subtract(multiply(multiply(ext(skill), ext(j.fatigue)), ext(250)), multiply(gk(1 - a).stC, ext(208))), ext(3150));
    return randomp(Math.trunc(x.h) || 1);
  }

  function ifShot(a: number) {
    const t = team[a], r = team[1 - a];
    if (!randomp(Math.trunc(t.shotProb))) return;
    if (!randomp(8)) {
      if (zonesOn) openAttack(a);
      else if (dribblingOn || headingOn) attack = { zone: 1, cut: 1 };
      formulaB(a);
      attack = undefined;
      headed = false;
      return;
    }
    const s = r.player[whoTackled(1 - a)];
    t.score++;
    say(a, 'OWNGOAL', strMin, r.name, s.name);
    s.owngoals++;
    s.ogmin.push(minute);
    gk(1 - a).conceded++;
    printScore();
    addEvent('own-goal', a, s.name);
  }

  function formulaB(a: number) {
    const t = team[a], r = team[1 - a];
    // What happens is decided first, with some players; then others are drawn to tell it.
    const s0 = whoShot(a);
    const assisted = randomp(7250) && whoAssisted(a) !== s0;
    // A dribble is played by the players who are named, unlike the rest of the chance.
    const dribble = dribblingOn && !assisted && randomp(Math.trunc(clamp(2500 + team[a].player[s0].dr * 500, 2500, 9500))) ? takeOn(a, s0) : undefined;
    const air = headingOn && assisted && randomp(!zonesOn ? CROSS.any : attack!.zone === 1 ? CROSS.centre : CROSS.wing) ? goUp(a) : undefined;
    if (air) attack!.cut *= clamp(1 - air.edge * 0.03, 0.5, 1.5);
    const tackled = tackleShot(a);
    const ontarget = !tackled && (air ? ifOntarget(a, air.shooter, t.player[air.shooter].he) : ifOntarget(a, s0)), goal = ontarget && (air ? ifGoal(a, air.shooter, HEADER + air.edge) : ifGoal(a, s0, t.player[s0].sh + (dribble ? (dribble.won ? 4 : -4) * dribblingK : 0)));

    const shooter = air?.shooter ?? (dribble ? s0 : whoShotB(a)), assister = air?.passer ?? whoAssistedB(a);
    let gotPast = dribble ? dribble.rival : whoTackledB(1 - a);
    const tackler = whoTackledB(1 - a);
    const js = t.player[shooter], ja = t.player[assister], jr = r.player[gotPast];
    const isAssisted = assisted && assister !== shooter;
    if (air) {
      headed = true;
      say(a, 'CROSS', strMin, t.name, ja.name, js.name);
      gotPast = 0;
      ja.keypasses++;
      t.passes++;
    } else if (isAssisted) {
      if (randomp(810)) say(a, 'GETS_PAST_ASS', strMin, t.name, ja.name, jr.name, js.name);
      else { say(a, 'ASSISTEDCHANCE', strMin, t.name, ja.name, js.name); gotPast = 0; }
      ja.keypasses++;
      t.passes++;
    } else if (dribble && !dribble.won) say(a, 'DRIBBLE_LOST', strMin, t.name, js.name, jr.name);
    else if (dribble || (!dribblingOn && randomp(4500))) say(a, 'GETS_PAST', strMin, t.name, js.name, jr.name);
    else { say(a, 'CHANCE', strMin, t.name, js.name); gotPast = 0; }

    if (tackled) {
      addEvent('tackled', a, js.name);
      if (air) { clearHeader(a, air.rival); return; }
      tackle(a, 1, gotPast, dribble && !dribble.won ? dribble.rival : undefined);
      return;
    }
    if (!air && randomp(goal ? 900 : 350) && isAssisted) {
      const keeper = gk(1 - a);
      say(a, 'ONE_ON_ONE', js.name, keeper.name);
      js.shots++;
      if (!ontarget) {
        js.shotsOff++; t.shotsOff++;
        addEvent('chance', a, js.name, keeper.name, 'one-on-one-missed');
        say(a, 'ONE_OFFTARGET', js.name, keeper.name);
        return;
      }
      t.shotsOn++; js.shotsOn++;
      if (goal) {
        say(a, 'ONE_GOAL', t.fullname);
        if (!goalCancelled(a, js)) countGoal(a, shooter, assister);
      } else if (randomp(8570)) {
        keeper.saves++;
        addEvent('chance', a, js.name, keeper.name, 'one-on-one-saved');
        say(a, 'ONE_SAVE', keeper.name);
        if (randomp(1200)) corner(a);
      } else {
        addEvent('chance', a, js.name, r.player[tackler].name, 'one-on-one-cleared');
        say(a, 'CLEARANCE', r.player[tackler].name);
      }
      return;
    }
    say(a, air ? 'HEADER' : 'SHOT', js.name);
    js.shots++;
    if (air) js.headers++;
    if (ontarget) {
      if (air) js.headersWon++;
      t.shotsOn++; js.shotsOn++;
      if (goal) goalWork(a, shooter, isAssisted ? assister : 0);
      else save(a, 1, shooter);
    } else offtarget(a, shooter, 1);
  }

  /** The attacker takes on a defender: dribbling against tackling. Getting past makes the attack harder to cut; failing, easier. */
  function takeOn(a: number, b: number): { rival: number; won: boolean } {
    const j = team[a].player[b], rival = whoTackledB(1 - a), r = team[1 - a].player[rival];
    const won = randomp(Math.trunc(clamp(5300 + (j.dr * j.fatigue - r.tk * r.fatigue) * 500 * dribblingK, 1200, 8800)));
    j.dribbles++;
    if (won) j.dribblesWon++;
    attack!.cut *= (won ? 0.35 : 1.6) ** dribblingK;
    return { rival, won };
  }

  /** A player in proportion to the weights. */
  function drawBy(a: number, weight: (j: Player, k: number) => number): number {
    const js = team[a].player, ws = js.map((j, k) => (k <= N && j.active === 1 && j.pos !== 'GK' ? weight(j, k) : 0));
    let v = (random(10000) / 10000) * ws.reduce((x, y) => x + y, 0);
    const k = ws.findIndex(w => w > 0 && (v -= w) < 0);
    return k > 0 ? k : Math.max(1, ws.findLastIndex(w => w > 0));
  }
  /** A ball in the air: who sends it, who goes for it, who marks him and the edge of the attacker, in points of shooting. */
  function goUp(a: number, taker?: number): { passer: number; shooter: number; rival: number; edge: number } {
    const passer = taker ?? whoAssistedB(a), corner = taker !== undefined;
    const by = (side: 0 | 1) => (j: Player, k: number) => (side === 0 && k === passer ? 0 : (j.he + 2) ** 2 * (corner ? 1 : JUMPS[j.pos]?.[side] ?? 1));
    const shooter = drawBy(a, by(0)), rival = drawBy(1 - a, by(1)), j = team[a].player[shooter], r = team[1 - a].player[rival];
    return { passer, shooter, rival, edge: (j.he * j.fatigue - r.he * r.fatigue) * 0.7 * headingK };
  }
  function clearHeader(a: number, rival: number) {
    const j = team[1 - a].player[rival];
    j.tackles++;
    j.headersWon++;
    say(a, 'HEADER_CLEARED', j.name);
    if (randomp(1200)) corner(a);
  }

  /** Counts the goal. With assister 0 there is no assist. */
  function countGoal(a: number, shooter: number, assister: number) {
    const t = team[a], j = t.player[shooter];
    t.score++;
    if (assister) t.player[assister].assists++;
    j.goals++;
    if (headed) j.headedGoals++;
    j.goalmin.push(minute);
    j.goalpen.push(false);
    gk(1 - a).conceded++;
    landmark(a, j);
    printScore();
    addEvent('goal', a, j.name, assister ? t.player[assister].name : undefined);
  }
  function goalWork(a: number, shooter: number, assister: number) {
    say(a, 'GOAL', team[a].fullname);
    if (!goalCancelled(a, team[a].player[shooter])) countGoal(a, shooter, assister);
  }
  function goalCancelled(a: number, j: Player): boolean {
    if (!randomp(300)) return false;
    say(1, 'GOALCANCELLED');
    addEvent('disallowed-goal', a, j.name);
    return true;
  }

  function landmark(a: number, j: Player) {
    if (j.goals === 3) say(a, 'HATTRICK');
    const total = j.goals + j.gls, d = team[a].score - team[1 - a].score;
    if (total % 10 === 0 || total % 25 === 0) say(a, 'LANDMARK', total);
    if (minute > 75) {
      if (d === 1) say(a, 'LATEWINNER');
      else if (d === 0) say(a, 'LATEEQUALISER');
      else if (d < -2) say(a, 'CONSOLATIONGOAL');
      else if (d < 0) say(a, 'HOPE');
    } else if (d === 1) say(a, 'LEAD');
    else if (d === 0) say(a, 'EQUALISED');
  }

  function save(a: number, cnr: number, shooter: number) {
    const keeper = gk(1 - a);
    keeper.saves++;
    addEvent('chance', a, team[a].player[shooter].name, keeper.name, 'saved');
    if (randomp(1200 * cnr)) {
      say(1 - a, 'SAVE4CORNER', keeper.name);
      corner(a);
    } else say(1 - a, 'SAVE', keeper.name);
  }
  function offtarget(a: number, shooter: number, cnr: number) {
    team[a].player[shooter].shotsOff++;
    team[a].shotsOff++;
    addEvent('chance', a, team[a].player[shooter].name, undefined, 'off-target');
    if (randomp(1200 * cnr)) {
      say(a, 'DEFLECTION4CORNER');
      corner(a);
    } else say(a, 'OFFTARGET');
  }
  function tackle(a: number, cnr: number, gotPast: number, by?: number) {
    const tackler = by ?? whoTackledB(1 - a), j = team[1 - a].player[tackler];
    j.tackles++;
    if (randomp(1200 * cnr)) {
      say(a, 'TACKLE4CORNER', j.name);
      corner(a);
    } else say(a, by || !gotPast || gotPast !== tackler ? 'TACKLE' : 'RECOVERY_TACKLE', j.name);
  }

  function corner(a: number) {
    const t = team[a], b = 1 - a;
    t.corners++;
    attack = undefined;
    headed = false;
    const cnrTaker = setPiecesOn ? setPieceTaker(a, t.cornerTaker) : whoAssisted(a);
    if (!setPiecesOn) whoAssisted(a); // the original draws a second player and discards it
    say(a, 'CORNER');
    say(a, 'CORNER_TAKEN', t.player[cnrTaker].name);
    const catchChance = toInt(subtract(add(multiply(gk(b).stC, ext(900)), ext(2250)), ext((setPiecesOn ? setPiece(t.player[cnrTaker]) : t.player[cnrTaker].ps) * 1150)));
    if (randomp(catchChance)) {
      say(a, 'CORNER_CAUGHT', gk(b).name);
      gk(b).saves++;
      return;
    }
    // A good delivery is harder to clear and easier to finish; a poor one, the opposite.
    const delivery = setPiecesOn ? setPiece(t.player[cnrTaker]) - 15 : 0;
    if (randomp(cutChance(a, setPiecesOn ? Math.trunc(4300 * clamp(1 - delivery * 0.05, 0.5 / Math.max(1, setPieceK), 1.4 * Math.max(1, setPieceK))) : 4300))) {
      const j = team[b].player[whoTackled(b)];
      say(a, 'CORNER_CLEARED', j.name);
      j.tackles++;
      team[b].tackles++;
      return;
    }
    if (headingOn && randomp(CROSS.corner)) { cornerHeader(a, cnrTaker, delivery); return; }
    let temp = 0;
    for (let k = 2; k <= N; k++) {
      const j = t.player[k];
      if (k !== cnrTaker && j.active === 1 && j.pos !== 'GK') temp += (j.sh + 10) * 100;
      ar[k] = ext(temp);
    }
    const shooter = pick(a, 2, random(Math.trunc(temp))), js = t.player[shooter];
    randomp(cutChance(a, 2640)); // uses up the draw, but a corner shot is never cut
    say(a, 'CORNER_SHOT', js.name);
    t.player[cnrTaker].deliveries++;
    js.shots++;
    if (ifOntarget(a, shooter)) {
      t.shotsOn++; js.shotsOn++;
      if (ifGoal(a, shooter, js.sh + delivery * 0.8)) goalWork(a, shooter, cnrTaker);
      else save(a, 2, shooter);
    } else offtarget(a, shooter, 2);
  }

  function cornerHeader(a: number, taker: number, delivery: number) {
    const t = team[a], { shooter, rival, edge } = goUp(a, taker), js = t.player[shooter];
    // A defender who is clearly better in the air gets there first.
    if (randomp(Math.trunc(clamp(-edge * 250, 0, 4000)))) { clearHeader(a, rival); return; }
    headed = true;
    say(a, 'HEADER', js.name);
    t.player[taker].deliveries++;
    js.shots++;
    js.headers++;
    if (ifOntarget(a, shooter, js.he)) {
      t.shotsOn++; js.shotsOn++; js.headersWon++;
      if (ifGoal(a, shooter, HEADER + edge + delivery * 0.8)) goalWork(a, shooter, taker);
      else save(a, 2, shooter);
    } else offtarget(a, shooter, 2);
    headed = false;
  }

  /** The chosen taker if still on the pitch; otherwise, the best outfield player left. */
  function setPieceTaker(a: number, chosen: number): number {
    const js = team[a].player;
    if (chosen && js[chosen].active === 1 && js[chosen].pos !== 'GK') return chosen;
    let best = 0;
    for (let k = 1; k <= N; k++) if (js[k].active === 1 && js[k].pos !== 'GK' && (!best || js[k].sp > js[best].sp)) best = k;
    return best || 1;
  }

  const penaltySkill = (j: Player) => (setPiecesOn ? (j.sh + setPiece(j)) / 2 : j.sh);

  // ---------- Fouls and cards ----------

  function ifFoul(a: number) {
    const t = team[a], b = 1 - a, r = team[b];
    if (!randomp(Math.trunc((Math.trunc((t.aggression * 13) / 16) + 100) * whistle))) {
      if (randomp(t.aggression * 2)) t.finalfouls++;
      return;
    }
    t.finalfouls++;
    const fouler = whoFouled(a), jf = t.player[fouler], jb = r.player[whoFouled(b)];
    const assister = whoAssistedB(b), shooter = whoShotB(b);
    const ja = r.player[assister], js = r.player[shooter], jp = t.player[whoTackledB(a)];
    const isGk = fouler === t.currentGk, isPenalty = randomp(isGk ? 7450 : 120);
    jf.fouls++;

    let play: string, isAssisted = false, offTheBall = false;
    if (randomp(5000) || assister === shooter) {
      play = randomp(4000) ? com('GETS_PAST', strMin, r.name, js.name, jp.name) : com('CHANCE', strMin, r.name, js.name);
    } else {
      play = randomp(700) ? com('GETS_PAST_ASS', strMin, r.name, ja.name, jp.name, js.name) : com('ASSISTEDCHANCE', strMin, r.name, ja.name, js.name);
      isAssisted = true;
    }
    play = parseCom(play, b);

    const red = randomp(Math.trunc(85 * severity)), yellow = !red && randomp(Math.trunc(3600 * severity)), warning = !red && !yellow && randomp(6350);
    const creditKeyPass = () => { ja.keypasses++; r.passes++; };
    /** Normal or serious foul: the play it stops is told first. */
    const withPlay = (ev: string) => {
      const f = parseCom(com(ev, jf.name), a);
      out(play);
      out(f);
      if (isAssisted && (red || yellow || warning)) creditKeyPass();
    };
    const violent = () => say(a, 'VIOLENTFOUL', strMin, t.name, jf.name, ja.name);
    const spitting = () => say(a, 'SPITTING', strMin, t.name, jf.name, jb.name);
    const professional = (gkCode: string) => {
      if (isGk) say(a, isPenalty ? 'GK_PROFOULPEN' : 'GK_PROFOUL', strMin, gkCode, js.name);
      else say(a, isPenalty ? 'PROFOULPEN' : 'PROFOUL', strMin, r.name, js.name, jf.name);
    };

    if (red) {
      const c = random(8001);
      let ev = 'BADREDCARD';
      redTs(a, fouler);
      if (c >= 6000) withPlay('SERIOUSFOUL');
      else if (c >= 3750) { violent(); creditKeyPass(); }
      else if (c >= 3600) spitting();
      else if (c >= 1200) professional(r.name);
      else { withPlay('FOUL'); ev = 'REDCARD'; }
      say(a, ev);
      sendOff(a, fouler, 'straight-red');
    } else if (yellow) {
      const first = !jf.yellowcards, c = random(6201);
      let bad = true;
      jf.warned = 0;
      if (c >= 6000) withPlay('SERIOUSFOUL');
      else if (c >= 5850 && !isPenalty) { violent(); offTheBall = true; }
      else if (c >= 5600 && !isPenalty) { spitting(); offTheBall = true; }
      else if (c >= 5000) professional(r.name);
      else { withPlay('FOUL'); bad = false; }
      const f = com(first ? (bad ? 'BADYELLOWCARD' : 'YELLOWCARD') : bad ? 'BADSECONDYELLOW' : 'SECONDYELLOWCARD');
      if (first) book(a, fouler, f);
      else secondYellow(a, fouler, f);
    } else if (warning) {
      const c = random(5751);
      if (c >= 5600) withPlay('SERIOUSFOUL');
      else if (c >= 5450 && !isPenalty) { violent(); offTheBall = true; }
      else if (c >= 5200 && !isPenalty) { spitting(); offTheBall = true; }
      else if (c >= 5100) professional(t.name);
      else withPlay('FOUL');
      if (!jf.warned) {
        say(a, 'WARNED');
        jf.warned = 1;
      } else if (!jf.yellowcards) book(a, fouler, com('PERSISTANTYELLOW'));
      else secondYellow(a, fouler, com('PERSISTANT2NDYELLOW'));
      condition(minute);
    } else withPlay('FOUL');

    if (offTheBall) return;
    if (isPenalty) penalty(b);
    else if ((randomp(1700 + t.aggression * 30) && randomp(Math.trunc(r.shotProb))) || fouler === t.currentGk) freekick(b);
  }

  function book(a: number, b: number, f: string) {
    const t = team[a], j = t.player[b];
    j.yellowcards++;
    j.yelmin = minute;
    t.yelcards++;
    t.yel[POS8.includes(j.pos) ? j.pos : 'FW']++;
    t.yelnum = b;
    addEvent('yellow', a, j.name);
    out(parseCom(f, a));
  }
  function secondYellow(a: number, b: number, f: string) {
    team[a].yelcards--;
    redTs(a, b);
    out(parseCom(f, a));
    sendOff(a, b, 'second-yellow');
  }
  function redTs(a: number, b: number) {
    const t = team[a], pos = t.player[b].pos;
    t.red[POS8.includes(pos) ? pos : 'FW']++;
    t.rednum = b;
  }

  function sendOff(a: number, b: number, detail: string) {
    const t = team[a], j = t.player[b];
    j.yellowcards = 0;
    j.redcards++;
    j.redmin = minute;
    j.active = 0;
    t.redcards++;
    redTs(a, b);
    addEvent('red', a, j.name, undefined, detail);
    if (t.currentGk === b) {
      t.currentGk = 20;
      condition(minute);
      if (t.currentGk === 20) {
        let last = 11, i = 12;
        while (last > 1 && t.player[last].active !== 1) last--;
        while (i <= N && !(t.player[i].pos === 'GK' && t.player[i].active === 3)) i++;
        const subsLeft = t.substitutions < numSubs, g = subsLeft && i <= N ? i : bestKeeper(a, subsLeft);
        if (t.player[g].active === 3) substitutePlayer(a, last, g, 'GK');
        else changePosition(a, g, 'GK');
        t.currentGk = g;
      }
    }
    condition(minute);
  }

  /** Best goalkeeping skill among those playing (and the bench, if a substitution is possible). */
  function bestKeeper(a: number, includeBench: boolean): number {
    let st = 0, g = 0;
    for (let n = 1; n <= N; n++) {
      const j = team[a].player[n];
      if ((j.active === 1 || (includeBench && j.active === 3)) && j.st > st) { st = j.st; g = n; }
    }
    return g;
  }

  /** Penalty for team a. */
  function penalty(a: number) {
    const t = team[a], b = 1 - a;
    if (t.player[t.penaltyTaker].active !== 1) {
      let sh = 0;
      t.penaltyTaker = 1;
      for (let n = 1; n <= N; n++) if (t.player[n].active === 1 && t.player[n].sh > sh) { t.penaltyTaker = n; sh = t.player[n].sh; }
    }
    const j = t.player[t.penaltyTaker], skill = penaltySkill(j);
    say(a, 'PENALTY', j.name);
    j.shots++;
    if (randomp(toInt(subtract(ext(8200 + skill * 150), multiply(gk(b).stC, ext(150)))))) {
      say(a, 'PEN_GOAL');
      t.score++;
      j.goals++;
      j.goalmin.push(minute);
      j.goalpen.push(true);
      j.shotsOn++; t.shotsOn++;
      gk(b).conceded++;
      landmark(a, j);
      printScore('...');
      addEvent('penalty-goal', a, j.name);
    } else if (randomp(5420)) {
      j.shotsOn++;
      gk(b).saves++;
      addEvent('missed-penalty', a, j.name, gk(b).name, 'saved');
      if (randomp(3050)) {
        say(a, 'PEN_SAVE4CORNER', gk(b).name);
        corner(a);
      } else say(a, 'PEN_SAVE', gk(b).name);
    } else {
      j.shotsOff++;
      addEvent('missed-penalty', a, j.name, undefined, 'off-target');
      say(a, 'PEN_OFFTARGET');
    }
  }

  /** Dangerous free kick for team a. */
  function freekick(a: number) {
    const t = team[a], taker = setPiecesOn ? setPieceTaker(a, t.freeKickTaker) : whoAssisted(a);
    let shooter = whoShot(a), js = t.player[shooter], passed = true;
    if (randomp(1220) && shooter !== taker) say(a, 'INDIRECT_FREEKICK');
    else if (randomp(3050) && shooter !== taker) say(a, 'FAR_FREEKICK');
    else {
      say(a, 'FREEKICK');
      passed = randomp(4050);
    }
    if (passed && taker !== shooter) {
      say(a, 'PASSED_FK', t.player[taker].name, js.name);
      if (tackleShot(a)) { tackle(a, 2, 0); return; }
      say(1 - a, 'SHOT', js.name);
    } else {
      if (setPiecesOn) { shooter = taker; js = t.player[taker]; }
      say(a, 'SHOT_FK', js.name);
      passed = false;
    }
    js.shots++;
    if (ifOntarget(a, shooter)) {
      t.shotsOn++; js.shotsOn++;
      if (setPiecesOn) t.player[taker].deliveries++;
      if (ifGoal(a, shooter, setPiecesOn ? (passed ? js.sh + (setPiece(t.player[taker]) - 15) * 0.8 : 14 + (setPiece(js) - 15) * 1.4) : js.sh)) goalWork(a, shooter, passed ? taker : 0);
      else save(a, 2, shooter);
    } else offtarget(a, shooter, 2);
  }

  // ---------- Injuries ----------

  function randomInjury(a: number) {
    const t = team[a], ag = team[1 - a].aggression;
    if (!randomp(Math.trunc(fitnessOn ? (150 + ag) / 100 : (400 + ag) / 50))) {
      if (randomp(Math.trunc((500 + ag) / 100))) say(a, 'KNOCK', strMin, t.name, t.player[randomActive(a)].name);
      return;
    }
    t.injuries++;
    let injured: number;
    if (fitnessOn) {
      // The lower the fitness, the likelier the injury.
      let temp = 0;
      for (let k = 1; k <= N; k++) {
        if (t.player[k].active === 1) temp += 190 - t.player[k].fitness;
        ar[k] = ext(temp);
      }
      injured = pick(a, 1, random(temp));
    } else injured = randomActive(a);
    const j = t.player[injured];
    say(a, 'INJURY', strMin, t.name, j.name);
    j.injmin = minute;
    addEvent('injury', a, j.name);
    j.active = 2;
    t.inj[POS8.includes(j.pos) ? j.pos : 'FW'] = 1;
    t.injnum = injured;
    condition(minute);
    if (t.substitutions >= numSubs) {
      j.active = 0;
      say(a, 'NOSUBSLEFT');
      if (j.pos === 'GK') emergencyKeeper(a);
    } else if (j.active === 2) {
      let b = 12;
      while (b <= N && !(t.player[b].active === 3 && (t.player[b].pos === j.pos || RELATED[j.pos]?.includes(t.player[b].pos)))) b++;
      if (b > N) {
        const h = j.pos === 'GK' ? 'st' : j.pos === 'DF' ? 'tk' : j.pos === 'FW' ? 'sh' : 'ps';
        let best = 0;
        b = 0;
        for (let k = 12; k <= N; k++) if (t.player[k].active === 3 && t.player[k][h] > best) { b = k; best = t.player[k][h]; }
      }
      if (b) substitutePlayer(a, injured, b, j.pos);
    }
    j.injured = 1;
    j.active = 0;
    if (t.currentGk === injured) {
      warnings.push(`min ${minute}: ${t.name} was left without a goalkeeper`);
      emergencyKeeper(a);
    }
  }
  function emergencyKeeper(a: number) {
    const g = bestKeeper(a, false);
    changePosition(a, g, 'GK');
    team[a].currentGk = g;
  }
  function randomActive(a: number): number {
    let k: number;
    do k = random(N + 1); while (k === 0 || team[a].player[k].active !== 1);
    return k;
  }

  // ---------- Substitutions and orders ----------

  /** PrintTacticsFormation: the original quits mid-match if the formation goes out of bounds. */
  function checkFormation() {
    for (const t of team) {
      const n = emptyCounts();
      for (let i = 1; i <= N; i++) if (t.player[i].active === 1) n[t.player[i].pos]++;
      const mf = n.MF + n.DM + n.AM;
      if (n.DF < lim.minDf || n.DF > lim.maxDf || mf < lim.minMf || mf > lim.maxMf || n.FW < lim.minFw || n.FW > lim.maxFw || n.DM > lim.maxDm || n.AM > lim.maxAm)
        warnings.push(`min ${minute}: the original quits here because of the formation of ${t.name}`);
    }
  }

  function substitutePlayer(a: number, playerOut: number, playerIn: number, where: string) {
    const [newpos, side] = splitPos(where), t = team[a], js = t.player[playerOut], je = t.player[playerIn];
    if (!js || !je || (js.active !== 1 && js.active !== 2) || je.active !== 3 || t.substitutions >= numSubs) return;
    js.active = 0;
    je.active = 1;
    je.subgames = 1;
    je.pos = newpos;
    // They take the place of the one going off, with the same instruction.
    je.side = side ?? js.side;
    je.instruction = js.instruction;
    if (playerOut === t.currentGk || newpos === 'GK') t.currentGk = playerIn;
    t.substitutions++;
    say(a, 'SUB', strMin, t.name, je.name, js.name, newpos);
    addEvent('substitution', a, je.name, js.name, newpos);
    updatePlayerStats();
    checkFormation();
  }

  function changeTactic(a: number, newTactic: string) {
    const t = team[a];
    if (newTactic === t.tactic) return;
    t.tactic = newTactic;
    say(a, 'CHANGETACTIC', strMin, t.name, t.fullname, newTactic);
    addEvent('tactic', a, undefined, undefined, newTactic);
    setLoadedTactics();
    updatePlayerStats();
    checkFormation();
  }

  function changePosition(a: number, b: number, where: string) {
    const [newpos, side] = splitPos(where), t = team[a], j = t.player[b];
    if (!j || b === t.currentGk || j.active !== 1) return;
    if (j.pos === newpos) {
      if (zonesOn && side && side !== j.side) { j.side = side; updatePlayerStats(); }
      return;
    }
    const rDf = t.red.DF + t.red.WB, rMf = t.red.DM + t.red.MF + t.red.AM, rFw = t.red.FW + t.red.SK;
    const n: Counts = { DF: rDf, MF: rMf, FW: rFw, DM: 0, AM: 0 };
    // With extended positions, the original forgets to subtract and add forwards here.
    if (j.pos !== 'FW' && j.pos in n) n[j.pos]--;
    for (let k = 1; k <= N; k++) if (t.player[k].active === 1 && t.player[k].pos in n) n[t.player[k].pos]++;
    if (newpos !== 'FW' && newpos in n) n[newpos]++;
    const mf = n.MF + n.DM + n.AM;
    if (n.DF >= lim.minDf && n.DF <= lim.maxDf + rDf && mf >= lim.minMf && mf <= lim.maxMf + rMf && n.FW >= lim.minFw && n.FW <= lim.maxFw + rFw
      && n.DM <= lim.maxDm + t.red.DM && n.AM <= lim.maxAm + t.red.AM) {
      say(a, 'CHANGEPOSITION', strMin, t.name, j.name, newpos);
      j.pos = newpos;
      if (side) j.side = side;
      addEvent('position', a, j.name, undefined, newpos);
    }
    updatePlayerStats();
    checkFormation();
  }

  function clearCondSettings() {
    for (const t of team) {
      if (!t.rednum && !t.yelnum && !t.injnum) continue;
      for (const c of [t.red, t.yel, t.inj]) for (const k of POS8) c[k] = 0;
      t.rednum = t.yelnum = t.injnum = 0;
    }
  }

  function isMet(a: number, c: Condition, curmin: number, score: number, shots: number): boolean {
    if ('value' in c) {
      const v = c.type === 'MIN' ? curmin : c.type === 'SCORE' ? score : shots;
      return c.operator === '>=' ? v >= c.value : c.operator === '<=' ? v <= c.value : v === c.value;
    }
    const k = c.type === 'RED' ? 'red' : c.type === 'YELLOW' ? 'yel' : 'inj';
    if (POS8.includes(c.who)) return team[a][k][c.who] >= 1;
    if (c.who[0] === 'O') return team[1 - a][k][c.who.slice(1)] >= 1;
    return Number(c.who) === team[a][`${k}num`];
  }

  function condition(curmin: number) {
    for (let a = 0; a <= 1; a++) {
      const t = team[a], r = team[1 - a];
      const score = t.score - r.score, shots = t.shotsOn + t.shotsOff - r.shotsOn - r.shotsOff;
      for (let i = 0; i < 4; i++) {
        let fulfilled = 0, last: Cond | undefined;
        for (const c of t.cond[i]) {
          if (!c.cs.every(x => isMet(a, x, curmin, score, shots))) continue;
          fulfilled++;
          last = c;
          if (i !== 1) execute(a, c);
        }
        // A tactic only changes if exactly one tactic order is fulfilled.
        if (fulfilled === 1) execute(a, last!);
      }
    }
  }

  function execute(a: number, c: Cond) {
    const t = team[a], o = c.o;
    if (o.type === 'SUB') {
      if (POS8.includes(o.playerOut)) {
        if (o.conditions.some(x => x.type === 'INJURED')) {
          for (let x = 1; x <= N; x++) if (t.player[x].active === 2) c.out = x;
        } else {
          let worst = 10000;
          for (let x = 1; x <= N; x++) {
            const j = t.player[x];
            if (j.active !== 1 || j.pos !== o.playerOut) continue;
            let v = j.goals * 30 + j.saves * 5 + j.tackles * 20 + j.keypasses * 11 + j.assists * 17 - j.fouls * 5 - j.yellowcards * 10
              - j.redcards * 100 - j.owngoals * 50 + j.shotsOn * 8 + j.shotsOff * 2;
            if (j.goals >= 3) v += 30;
            if (!team[1 - a].score && j.minutes >= 75 && (j.pos === 'GK' || j.pos === 'DF')) v += 20;
            if (v < worst) { c.out = x; worst = v; }
          }
        }
      }
      substitutePlayer(a, c.out, o.playerIn, o.pos);
    } else if (o.type === 'TACTIC') changeTactic(a, o.tactic);
    else if (o.type === 'CHANGEPOS') { if (splitPos(o.pos)[0] !== 'GK') changePosition(a, o.player, o.pos); }
    else t.teamagg = o.agg;
  }

  // ---------- Half-time ----------

  function halfTimeTeam(a: number): HalfTimeTeam {
    const t = team[a], total = team[0].posMin + team[1].posMin, home = Math.round((team[0].posMin * 100) / total);
    return {
      code: t.name, name: t.fullname, tactic: t.tactic, aggression: t.teamagg, substitutionsLeft: Math.max(0, numSubs - t.substitutions),
      goals: t.score, attempts: t.shotsOn + t.shotsOff, shotsOnTarget: t.shotsOn, possession: a === 0 ? home : 100 - home, corners: t.corners, fouls: t.finalfouls, yellowCards: t.yelcards, redCards: t.redcards,
      players: t.player.slice(1, N + 1).map(j => ({
        name: j.name, pos: j.pos, side: j.side, status: j.active === 1 ? 'playing' : j.active === 3 ? 'bench' : 'off', fitness: Math.trunc(j.fatigue * 100),
        goals: j.goals, yellowCards: j.yellowcards, redCards: j.redcards, injured: j.injured,
      })),
    };
  }
  function changeAtHalfTime(a: number, c: HalfTimeChanges) {
    const problems = validateHalfTime(halfTimeTeam(a), c, config), t = team[a];
    if (problems.length) throw new Error(`${t.name}: ${problems.join('. ')}`);
    const find = (name: string) => t.player.findIndex((j, i) => i > 0 && j.name === name);
    for (const s of c.substitutions ?? []) {
      const js = t.player[find(s.playerOut)], je = t.player[find(s.playerIn)], place = s.pos === undefined ? undefined : parsePosition(s.pos);
      js.active = 0;
      je.active = je.subgames = 1;
      je.pos = place?.pos ?? js.pos;
      je.side = place?.side ?? js.side;
      je.instruction = place ? place.instruction : js.instruction;
      t.substitutions++;
      say(a, 'SUB', strMin, t.name, je.name, js.name, je.pos);
      addEvent('substitution', a, je.name, js.name, je.pos);
    }
    for (const x of c.positions ?? []) {
      const j = t.player[find(x.player)], place = parsePosition(x.pos), moved = j.pos !== place.pos;
      j.pos = place.pos;
      j.side = place.side ?? j.side;
      j.instruction = place.instruction;
      if (!moved) continue;
      say(a, 'CHANGEPOSITION', strMin, t.name, j.name, j.pos);
      addEvent('position', a, j.name, undefined, j.pos);
    }
    t.currentGk = t.player.findIndex(j => j.active === 1 && j.pos === 'GK');
    if (c.aggression !== undefined) t.teamagg = c.aggression;
    if (c.cancelOrders) t.cond = [[], [], [], []];
    if (c.tactic !== undefined && c.tactic !== t.tactic) {
      t.tactic = c.tactic;
      say(a, 'CHANGETACTIC', strMin, t.name, t.fullname, c.tactic);
      addEvent('tactic', a, undefined, undefined, c.tactic);
      setLoadedTactics();
    }
  }

  // ---------- Extra time and penalties ----------

  function runExtratime(): boolean {
    const htinj = random(3), ftinj = random(3); // drawn even if there is no extra time
    halft = 2;
    if (!input.extraTime || team[0].score !== team[1].score) return false;
    increasePlayerFatigue(BEFORE_EXTRA_TIME);
    out(`\n${com('COMM_EXTRATIME')}\n`);
    addEvent('extra-time', 0);
    for (minute = 91; minute <= 120 + ftinj; minute++) {
      clearCondSettings();
      if (minute === 105 + htinj && halft === 2) {
        out(`\n${com('COMM_HALFTIME')}\n`);
        halft = 3;
        minute = 106;
      }
      strMin = p(minute, 2);
      posessionCount();
      minuteCount();
      announceAddedTime(103, htinj);
      announceAddedTime(118, ftinj);
      increasePlayerFatigue(MINUTE);
      updatePlayerStats();
      for (let j = 0; j <= 1; j++) { ifShot(j); ifFoul(j); randomInjury(j); }
      condition(minute);
    }
    return true;
  }

  function runPenaltyShootout(): [number, number] {
    const pen: [number, number] = [0, 0], dif = () => pen[0] - pen[1];
    out(`\n${com('PENALTYSHOOTOUT')}\n`);
    const onPitch = team.map(t => t.player.filter(j => j.active === 1).sort((x, y) => penaltySkill(y) - penaltySkill(x)));
    const takers = Math.min(onPitch[0].length, onPitch[1].length);
    const shoot = (a: number, n: number) => {
      const j = onPitch[a][n % takers], g = gk(1 - a);
      out(`\n${com('PS_OUT_PEN', j.name)}`);
      if (randomp(8200 + penaltySkill(j) * 150 - g.st * 150)) {
        say(a, 'PEN_GOAL');
        pen[a]++;
        out(`\n          ...  ${team[0].fullname} ${pen[0]}-${pen[1]} ${team[1].fullname}...`);
      } else {
        const r = random(10);
        say(a, r <= 1 ? 'PEN_SAVE4CORNER' : r <= 4 ? 'PEN_SAVE' : 'PEN_OFFTARGET', g.name);
      }
    };
    let n = 0;
    series: for (; n < 5; n++) for (let a = 0; a <= 1; a++) {
      shoot(a, n);
      if (a === 0 ? dif() > 5 - n || -dif() > 4 - n : Math.abs(dif()) > 4 - n) break series;
    }
    while (dif() === 0) {
      shoot(0, n);
      shoot(1, n);
      n = n === takers - 1 ? 0 : n + 1;
    }
    const g = dif() > 0 ? 0 : 1;
    out(`\n${com('WONPENALTYSHOOTOUT', team[g].fullname)}\n\n`);
    addEvent('shootout', g, undefined, undefined, `${pen[0]}-${pen[1]}`);
    return pen;
  }

  // ---------- Abilities and man of the match ----------

  function calculateAbility() {
    const v = (k: string) => num(config, k), abs = v('Skill_Abs') ? 1 : 0;
    for (let a = 0; a <= 1; a++) {
      const t = team[a], js = t.player, conceded = team[1 - a].score;
      for (let i = 1; i <= N; i++) {
        const j = js[i], cards = v('AB_Yellow') * j.yellowcards + v('AB_Red') * j.redcards, ownGoalPoints = v('AB_OG') * j.owngoals;
        const outfieldCards = j.pos === 'GK' ? 0 : cards;
        j.shAb = (v('AB_Goal') - abs * j.sh) * j.goals + (v('AB_Sht_On') - abs * j.sh) * j.shotsOn + (v('AB_Sht_Off') - abs * j.sh) * j.shotsOff + outfieldCards;
        j.psAb = (v('AB_Assist') - abs * j.ps) * j.assists + (v('AB_Kps') - abs * j.ps) * j.keypasses + ownGoalPoints + outfieldCards;
        j.tkAb = (v('AB_Ktk') - abs * j.tk) * j.tackles + ownGoalPoints + outfieldCards;
        if (dribblingOn) j.drAb = (v('AB_Dribble') - abs * j.dr) * j.dribblesWon + outfieldCards;
        if (setPiecesOn) j.spAb = (v('AB_Set') - abs * j.sp) * j.deliveries;
        if (headingOn) j.hdAb = (v('AB_Header') - abs * j.he) * j.headersWon + outfieldCards;
        j.stAb = (v('AB_Sav') - abs * j.st) * j.saves + v('AB_Concede') * j.conceded + (j.pos === 'GK' ? cards : 0);
      }
      const share = (x: number) => {
        let previous = 0;
        for (let k = 0; k < 2; k++) {
          let n: number;
          do n = random(N) + 1; while (!js[n].minutes || n === previous);
          if (js[n].pos === 'GK') js[n].stAb += x;
          else { js[n].tkAb += x; js[n].psAb += x; js[n].shAb += x; }
          previous = n;
        }
      };
      if (t.score > conceded) share(v('AB_Victory_Random'));
      if (t.score < conceded) share(v('AB_Defeat_Random'));
      if (conceded === 0) {
        const g = js.findIndex(j => j.minutes > 45 && j.pos === 'GK'), keeper = js[g < 0 ? 1 : g];
        keeper.stAb += v('AB_Clean_Sheet') - abs * keeper.st;
        if (js.some(j => j.minutes && j.pos === 'DF')) {
          let n: number;
          do n = random(N) + 1; while (!js[n].minutes || js[n].pos !== 'DF');
          js[n].tkAb += v('AB_Clean_Sheet') - abs * js[n].tk;
        }
      }
      // A point of the roster is a part of one of ESMS+, so it takes that much less to earn it.
      if (unit !== 1) for (const j of js) for (const k of ['stAb', 'tkAb', 'psAb', 'shAb', 'drAb', 'spAb', 'hdAb'] as const) j[k] = Math.round(j[k] * unit);
    }
  }

  function manOfTheMatch(): { name: string; team: 0 | 1 } {
    const top = [0, 0], bestIndex = [1, 1];
    for (let a = 0; a <= 1; a++) for (let k = 1; k <= N; k++) {
      const j = team[a].player[k], conceded = team[1 - a].score;
      let v = j.goals * 679 + j.saves * 100 + j.tackles * 238 + j.keypasses * 193 + j.assists * 700 - j.fouls * 15 - j.yellowcards * 75
        - j.redcards * 5000 - j.owngoals * 679 + j.shotsOn * 250 + j.shotsOff * 64;
      if (j.goals >= 3) v += 1000;
      if (j.minutes >= 75 && (j.pos === 'GK' || j.pos === 'DF')) v += conceded ? -306 * conceded : 500;
      if (team[a].score > conceded) v += 18;
      if (v > top[a]) { top[a] = v; bestIndex[a] = k; }
    }
    const g = top[0] >= top[1] ? 0 : 1;
    team[g].player[bestIndex[g]].mom = 1;
    team[1 - g].player[bestIndex[1 - g]].mom = 2;
    return { name: team[g].player[bestIndex[g]].name, team: g };
  }

  // ---------- Reports ----------

  function formation(a: number): string {
    const n = (pos: string) => team[a].player.filter(j => j.active === 1 && j.pos === pos).length;
    const dm = n('DM'), am = n('AM');
    return `${n('DF')}-${dm ? `${dm}-` : ''}${n('MF')}-${am ? `${am}-` : ''}${n('FW')} ${team[a].tactic}`;
  }

  function header() {
    const date = (input.date ?? new Date()).toDateString().slice(0, 10), blank = `${' '.repeat(39)}|\n`;
    out(`${(config.values.Games ?? 'Unknown Match Type').replaceAll('_', ' ')}, ${team[0].fullname} vs. ${team[1].fullname}${homeBonus ? '' : ' - Neutral Venue'} (${date})\n\n\n`);
    for (const t of team) t.manager = com('COMM_MANAGER', t.fullname);
    stadium = com('COMM_STAD');
    out(`${p(team[0].fullname, 37)}  |  ${team[1].fullname}${com('STARTINGFORMATION', formation(0), formation(1))}\n${blank}${blank}`);
    for (let d = 1; d <= N; d++) {
      const l = team[0].player[d], v = team[1].player[d];
      if (d <= 11) out(`${p(l.name, 34)}${p(l.pos, 3)}  |  ${pd(v.pos, 3)}${v.name}\n`);
      else out(`${p(l.name, 34)} SUB |  SUB ${v.name}\n`);
      if (d === 11) out(blank);
    }
    com('COMM_REFEREE'); // uses up randomness even though the name is not used
    out('\n\n\n');
  }

  function announceAddedTime(min: number, added: number) {
    if (minute === min) out(added > 1 ? com('INJ_TIMEB', min, added) : com('INJ_TIMEA', min));
  }

  function report(homeShare: number) {
    const mom = com('COMM_MOM');
    /** List sorted by minute. The original decides "N/A" from the team's counter. */
    const list = (count: number, xs: { min: number; txt: string }[]) =>
      count ? ` ${xs.sort((a, b) => a.min - b.min).map(x => x.txt).join(', ')}` : ' N/A';
    out(`${com('COMM_DETAILS')}\n${LINE}\n`);
    for (let a = 0; a <= 1; a++) {
      const t = team[a], js = t.player.slice(1, N + 1), rs = team[1 - a].player;
      const best = js.find(j => j.mom)!;
      const goals = js.flatMap((j, i) => {
        const r = rs[i + 1], xs: { min: number; txt: string }[] = [];
        if (r.owngoals) xs.push({ min: r.ogmin[0], txt: `${r.name} (${r.ogmin.map(m => `${m} og`).join(',')})` });
        if (j.goals) xs.push({ min: j.goalmin[0], txt: `${j.name} (${j.goalmin.map((m, k) => m + (j.goalpen[k] ? ' pen' : '')).join(',')})` });
        return xs;
      });
      const withMinute = (c: 'redcards' | 'yellowcards' | 'injured', m: 'redmin' | 'yelmin' | 'injmin') =>
        js.filter(j => j[c]).map(j => ({ min: j[m], txt: `${j.name} (${j[m]})` }));
      out(`${t.fullname} ${com('COMM_INFO')}\n${LINE}\n`);
      out(`${pd(com('COMM_PERFORMER'), 21)}: ${best.name}${best.mom === 1 ? mom : ''}\n`);
      out(`${pd(com('COMM_GOALS'), 21)}:${list(t.score, goals)}\n`);
      out(`${pd(com('COMM_SENTOFF'), 21)}:${list(t.redcards, withMinute('redcards', 'redmin'))}`);
      out(`${pd(com('COMM_BOOKED'), 22)}:${list(t.yelcards, withMinute('yellowcards', 'yelmin'))}`);
      out(`${pd(com('COMM_INJURED'), 22)}:${list(t.injuries, withMinute('injured', 'injmin'))}\n${LINE}\n`);
    }
    out(`${com('COMM_STATS')}\n${LINE}\n${p(team[0].fullname, 40)}  |    ${team[1].fullname}`);
    const row = (ev: string, f: (x: Team, a: number) => number) =>
      out(`${pd(com(ev), 22)}:         ${p(f(team[0], 0), 3)}        |       ${f(team[1], 1)}`);
    row('COMM_ATTEMPTS', x => x.shotsOff + x.shotsOn);
    row('COMM_SHOTSOFFTARGET', x => x.shotsOff);
    row('COMM_SHOTSONTARGET', x => x.shotsOn);
    row('COMM_POS', (_, a) => (a ? 100 - homeShare : homeShare));
    row('COMM_CORNERS', x => x.corners);
    row('COMM_RED', x => x.redcards);
    row('COMM_YELLOW', x => x.yelcards);
    row('COMM_SUBS', x => x.substitutions);
    row('COMM_FOULS', x => x.finalfouls);
    row('COMM_TACKLES', x => x.tackles);
    row('COMM_PASSES', x => x.passes);
    out(`\n${LINE}${pd(com('COMM_SCORE'), 22)}: ${team[0].fullname} ${team[0].score} - ${team[1].score} ${team[1].fullname}\n${LINE}\n`);
    for (const t of team) {
      out(`\n\nPlayer Statistics - ${t.fullname}`);
      out(`\nName          Pos  St  Tk  Ps  Sh  Ag | Min Sav Ktk Kps Ass Sht Gls Yel Red KAb TAb PAb SAb\n${LINE}`);
      for (const j of t.player.slice(1, N + 1)) {
        const n3 = (...v: number[]) => v.map(x => p(x, 3)).join(' ');
        out(`\n${pd(j.name, 13)} ${p(j.pos, 3)} ${n3(...[j.st, j.tk, j.ps, j.sh].map(x => Math.round(x * unit)), j.ag)} | ${n3(j.minutes, j.saves, j.tackles, j.keypasses,
          j.assists, j.shots, j.goals, j.yellowcards, j.redcards, j.stAb, j.tkAb, j.psAb, j.shAb)}`);
      }
    }
    out(`\n${input.seed >>> 0} Produced from ESMS+ V3.40`);
  }

  function teamResult(t: Team, possession: number): TeamResult {
    const dpY = num(config, 'DP_for_Yellow'), dpR = num(config, 'DP_for_Red');
    return {
      code: t.name, name: t.fullname, goals: t.score, halfTimeGoals: t.htscore, attempts: t.shotsOn + t.shotsOff, shotsOffTarget: t.shotsOff,
      shotsOnTarget: t.shotsOn, possession, corners: t.corners, yellowCards: t.yelcards, redCards: t.redcards,
      substitutions: t.substitutions, fouls: t.finalfouls, tackles: t.tackles, keyPasses: t.passes,
      ...(zonesOn && { zones: { L: t.zones[0], C: t.zones[1], R: t.zones[2] } }),
      players: t.player.slice(1, N + 1).map(j => ({
        name: j.name, pos: j.pos, played: j.minutes > 0 ? 1 : 0, asSub: j.subgames, minutes: j.minutes, manOfTheMatch: j.mom === 1 ? 1 : 0,
        saves: j.saves, conceded: j.conceded, tackles: j.tackles, keyPasses: j.keypasses, shots: j.shots, shotsOnTarget: j.shotsOn,
        goals: j.goals, assists: j.assists, yellowCards: j.yellowcards, redCards: j.redcards, dp: j.yellowcards * dpY + j.redcards * dpR,
        ...(dribblingOn && { dribbles: j.dribbles, dribblesWon: j.dribblesWon, dab: j.drAb }), ...(setPiecesOn && { spab: j.spAb }),
        ...(headingOn && { headers: j.headers, headedGoals: j.headedGoals, headersWon: j.headersWon, hab: j.hdAb }),
        injured: j.injured, kab: j.stAb, tab: j.tkAb, pab: j.psAb, sab: j.shAb,
        fitness: toInt(t.tactic === 'T' ? divide(multiply(ext(j.fatigue), ext(10000)), ext(ttactic)) : multiply(ext(j.fatigue), HUNDRED)),
      })),
    };
  }

  // ---------- The match ----------

  setLoadedTactics();
  header();
  updatePlayerStats();
  const htinjtime = random(4) + 1, ftinjtime = random(4) + 1;
  for (minute = 1; minute <= 90 + ftinjtime; minute++) {
    if (minute === 46 + htinjtime && halft === 0) { // the first half lasts 45 minutes, the added time and one more
      out(`\n${com('COMM_HALFTIME')}\n${com('COMM_HTSCORE', team[0].fullname, team[0].score, team[1].score, team[1].fullname)}\n`);
      addEvent('half-time', 0);
      halft = 1;
      minute = 46;
      for (const t of team) t.htscore = t.score;
      increasePlayerFatigue(HALF_TIME);
      if (firstHalf) return { teams: [halfTimeTeam(0), halfTimeTeam(1)], events, commentary: comm.join('') };
      strMin = p(minute, 2);
      input.halfTime?.forEach((c, a) => { if (c) changeAtHalfTime(a, c); });
    }
    strMin = p(minute, 2);
    posessionCount();
    minuteCount();
    announceAddedTime(43, htinjtime);
    announceAddedTime(88, ftinjtime);
    increasePlayerFatigue(MINUTE);
    updatePlayerStats();
    condition(minute);
    clearCondSettings();
    for (let j = 0; j <= 1; j++) { ifShot(j); ifFoul(j); randomInjury(j); }
  }
  const final90 = [...team.map(t => t.score)];
  const extraTimePlayed = runExtratime();
  const shootout = input.extraTime && final90[0] === final90[1] && team[0].score === team[1].score ? runPenaltyShootout() : undefined;
  addEvent('full-time', 0);
  out(`\n${com('COMM_FULLTIME')}\n\n\n\n\n`);
  calculateAbility();
  const mom = manOfTheMatch();
  const pos = team.map(x => x.posMin + x.shotsOff + x.shotsOn + 14), homePossession = Math.trunc((pos[0] * 100) / (pos[0] + pos[1]));
  report(homePossession);
  const teams: [TeamResult, TeamResult] = [teamResult(team[0], homePossession), teamResult(team[1], 100 - homePossession)];
  return { seed: input.seed >>> 0, teams, shootout, extraTimePlayed, manOfTheMatch: mom, events, commentary: comm.join(''), stt: teams.map(stt).join(''), warnings };
}

/** A team's block in the original's .stt file. */
function stt(e: TeamResult): string {
  const rows = e.players.map(j => `${pd(j.name, 13)} ${[j.played, j.asSub, j.minutes, j.manOfTheMatch, j.saves, j.conceded, j.tackles, j.keyPasses,
    j.shots, j.goals, j.assists, j.dp, j.injured, j.kab, j.tab, j.pab, j.sab, -999, j.fitness].map(v => p(v, 3)).join(' ')}\n`);
  return `${e.code} ${e.goals}\n${rows.join('')}\n`;
}
