// ESMS engine. GPL v2 or later.
//
// Replaces the players of a lineup who cannot play. Not part of the original ESMS.
import type { Lineup, PlayerRecord, Side } from './data.ts';

/** How useful a player is in a position (and a side, if both are known), at their current fitness. */
export function valueAt(j: PlayerRecord, pos: string, side?: Side): number {
  const v = { GK: j.st * 2, DF: j.tk * 2, DM: j.tk + j.ps, MF: j.ps * 2, AM: j.ps + j.sh, FW: j.sh * 2 }[pos] ?? 0;
  return v * (pos === 'GK' ? 1 : j.fit / 100) * (side && j.side && !j.side.includes(side) ? 0.75 : 1);
}

export function replaceUnavailable(a: Lineup, roster: PlayerRecord[]): { lineup: Lineup; changes: { playerOut: string; playerIn: string }[] } {
  const records = new Map(roster.map(j => [j.name, j])), available = (n: string) => { const j = records.get(n); return !!j && j.inj === 0 && j.sus === 0; };
  const js = a.players.map(j => ({ ...j })), changes: { playerOut: string; playerIn: string }[] = [];
  const best = (names: string[], pos: string, side?: Side) => names.filter(available).sort((x, y) => valueAt(records.get(y)!, pos, side) - valueAt(records.get(x)!, pos, side))[0];
  const outside = () => roster.map(j => j.name).filter(n => !js.some(j => j.name === n));
  for (let i = 0; i < js.length; i++) {
    if (available(js[i].name)) continue;
    const playerOut = js[i].name;
    // A starter is covered by the best of the bench and the players left out; a bench spot, by one left out.
    const includeBench = i < 11 ? js.slice(11).map(j => j.name) : [], playerIn = best([...includeBench, ...outside()], js[i].pos, js[i].side);
    if (!playerIn) continue;
    const k = js.findIndex(j => j.name === playerIn);
    js[i].name = playerIn;
    changes.push({ playerOut, playerIn });
    if (k >= 0) js[k].name = playerOut; // their spot on the bench is covered later
  }
  const penaltyTaker = available(a.penaltyTaker) && js.some(j => j.name === a.penaltyTaker) ? a.penaltyTaker : best(js.slice(0, 11).map(j => j.name), 'FW') ?? a.penaltyTaker;
  const lineup: Lineup = { ...a, players: js, penaltyTaker };
  // Without a taker the engine chooses. The man marker hands the job to whoever takes their place.
  for (const k of ['cornerTaker', 'freeKickTaker'] as const) if (lineup[k] && !js.some(j => j.name === lineup[k])) delete lineup[k];
  const marker = a.marking && changes.find(c => c.playerOut === a.marking!.marker);
  if (marker) lineup.marking = { ...a.marking!, marker: marker.playerIn };
  return { lineup, changes };
}
