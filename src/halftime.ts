// ESMS engine. GPL v2 or later.
//
// Not in ESMS+: the pause at half-time, when each team can change its tactic and its players.
import { num, POSITIONS, parsePosition, SIDES, TACTICS, type Config, type Side } from './data.ts';
import { en } from './locales/en.ts';
import type { Locale } from './locales/locale.ts';
import type { MatchEvent } from './match.ts';

/** What a team changes at half-time; all of it optional. Players go by name and positions are written as in a lineup: "LB", "DF:L"... */
export type HalfTimeChanges = {
  tactic?: string;
  aggression?: number;
  /** Without a position, the substitute takes the place of the one going off. */
  substitutions?: { playerOut: string; playerIn: string; pos?: string }[];
  positions?: { player: string; pos: string }[];
  /** Drops the orders of the lineup, which would otherwise go on and could undo these changes. */
  cancelOrders?: boolean;
};
export type HalfTimePlayer = {
  name: string; pos: string; side: Side; status: 'playing' | 'bench' | 'off';
  /** From 0 to 100, already rested. */
  fitness: number; goals: number; yellowCards: number; redCards: number; injured: number;
};
export type HalfTimeTeam = {
  code: string; name: string; tactic: string; aggression: number; substitutionsLeft: number;
  goals: number; attempts: number; shotsOnTarget: number; possession: number; corners: number; fouls: number; yellowCards: number; redCards: number;
  players: HalfTimePlayer[];
};
/** The first half. It does not carry the seed: whoever has it could play the second half in advance. */
export type HalfTime = { teams: [HalfTimeTeam, HalfTimeTeam]; events: MatchEvent[]; commentary: string };

/** Returns the problems that prevent making the changes; empty if they are valid. */
export function validateHalfTime(team: HalfTimeTeam, changes: HalfTimeChanges, c: Config, locale: Locale = en): string[] {
  const L = locale.lineup, H = locale.halfTime, e: string[] = [];
  const posOk = (x: string) => { const { pos, side } = parsePosition(x); return POSITIONS.includes(pos) && (side === undefined || SIDES.includes(side)); };
  const status = new Map(team.players.map(j => [j.name, j.status])), pos = new Map(team.players.filter(j => j.status === 'playing').map(j => [j.name, j.pos]));
  const count = () => {
    const n = (...ps: string[]) => [...pos.values()].filter(x => ps.includes(x)).length;
    return { GK: n('GK'), DF: n('DF'), MF: n('DM', 'MF', 'AM'), DM: n('DM'), AM: n('AM'), FW: n('FW') };
  };
  const before = count(), subs = changes.substitutions ?? [];
  if (changes.tactic !== undefined && !TACTICS.includes(changes.tactic)) e.push(L.unknownTactic(changes.tactic));
  if (changes.aggression !== undefined && (!Number.isInteger(changes.aggression) || changes.aggression < 1 || changes.aggression > 20)) e.push(L.aggression);
  if (subs.length > team.substitutionsLeft) e.push(H.tooMany(team.substitutionsLeft));
  for (const s of subs) {
    const place = pos.get(s.playerOut);
    if (place === undefined || status.get(s.playerOut) !== 'playing') { e.push(H.notPlaying(s.playerOut)); continue; }
    if (status.get(s.playerIn) !== 'bench') { e.push(H.notOnBench(s.playerIn)); continue; }
    if (s.pos !== undefined && !posOk(s.pos)) { e.push(L.unknownPosition(s.playerIn, s.pos)); continue; }
    pos.delete(s.playerOut);
    pos.set(s.playerIn, s.pos === undefined ? place : parsePosition(s.pos).pos);
    status.set(s.playerIn, 'off'); // comes on only once, and does not go off again
  }
  for (const p of changes.positions ?? []) {
    if (!pos.has(p.player)) e.push(H.notPlaying(p.player));
    else if (!posOk(p.pos)) e.push(L.unknownPosition(p.player, p.pos));
    else pos.set(p.player, parsePosition(p.pos).pos);
  }
  const after = count();
  if (after.GK !== 1) e.push(H.oneKeeper);
  // After a red card or an injury a line may already be out of range: that is not a problem unless it gets worse.
  const range = (line: keyof typeof L.lines, min: number, max: number) => {
    if ((after[line] < min && after[line] < before[line]) || (after[line] > max && after[line] > before[line])) e.push(L.range(L.lines[line], after[line], min, max));
  };
  range('DF', num(c, 'Min_DF'), num(c, 'Max_DF', 10));
  range('MF', num(c, 'Min_MF'), num(c, 'Max_MF', 10));
  range('DM', 0, num(c, 'Max_DM', 10));
  range('AM', 0, num(c, 'Max_AM', 10));
  range('FW', num(c, 'Min_FW'), num(c, 'Max_FW', 10));
  return e;
}
