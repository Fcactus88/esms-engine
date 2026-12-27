// ESMS engine. GPL v2 or later.
//
// Replaces the players of a lineup who cannot play. Not part of the original ESMS.
import type { Lineup, PlayerRecord } from './data.ts';

/** How useful a player is in a position, at their current fitness. */
export function valueAt(j: PlayerRecord, pos: string): number {
  const v = { GK: j.st * 2, DF: j.tk * 2, DM: j.tk + j.ps, MF: j.ps * 2, AM: j.ps + j.sh, FW: j.sh * 2 }[pos] ?? 0;
  return v * (pos === 'GK' ? 1 : j.fit / 100);
}

export function replaceUnavailable(a: Lineup, roster: PlayerRecord[]): { lineup: Lineup; changes: { playerOut: string; playerIn: string }[] } {
  const records = new Map(roster.map(j => [j.name, j])), available = (n: string) => { const j = records.get(n); return !!j && j.inj === 0 && j.sus === 0; };
  const js = a.players.map(j => ({ ...j })), changes: { playerOut: string; playerIn: string }[] = [];
  const best = (names: string[], pos: string) => names.filter(available).sort((x, y) => valueAt(records.get(y)!, pos) - valueAt(records.get(x)!, pos))[0];
  const outside = () => roster.map(j => j.name).filter(n => !js.some(j => j.name === n));
  for (let i = 0; i < js.length; i++) {
    if (available(js[i].name)) continue;
    const playerOut = js[i].name;
    // A starter is covered by the best of the bench and the players left out; a bench spot, by one left out.
    const includeBench = i < 11 ? js.slice(11).map(j => j.name) : [], playerIn = best([...includeBench, ...outside()], js[i].pos);
    if (!playerIn) continue;
    const k = js.findIndex(j => j.name === playerIn);
    js[i].name = playerIn;
    changes.push({ playerOut, playerIn });
    if (k >= 0) js[k].name = playerOut; // their spot on the bench is covered later
  }
  const penaltyTaker = available(a.penaltyTaker) && js.some(j => j.name === a.penaltyTaker) ? a.penaltyTaker : best(js.slice(0, 11).map(j => j.name), 'FW') ?? a.penaltyTaker;
  return { lineup: { ...a, players: js, penaltyTaker }, changes };
}
