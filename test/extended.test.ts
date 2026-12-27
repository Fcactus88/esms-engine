// What is not in ESMS+: zones, set pieces, dribbling, age, instructions, man marking and training.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import {
  DATA_DIR, en, extend, parseConfig, parseLineup, parsePhrases, parseRoster, parseTactics, playMatch, replaceUnavailable, trainRoster, updateRoster,
  validateLineup, writeLineup, writeRoster, type Config, type Lineup, type PlayerRecord,
} from '../src/index.ts';

const read = (...f: string[]) => readFileSync(join(DATA_DIR, ...f), 'utf8').replaceAll('\r\n', '\n');
const base = parseConfig(read('league.dat')), all = extend(base), tactics = parseTactics(read('tactics.dat')), phrases = parsePhrases(read('phrases.en.dat'));
type Team = { roster: PlayerRecord[]; lineup: Lineup };
const team = (c: string): Team => ({ roster: parseRoster(read('teams', `${c}.txt`)), lineup: parseLineup(read('teams', `${c}sht.txt`)) });
const amb = team('amb'), sto = team('sto');
const play = (config: Config, seed: number, home = amb, away = sto) => playMatch({ config, tactics, phrases, home, away, seed, neutral: true, date: new Date(2026, 0, 1) });
const series = (config: Config, home: Team, away: Team, n = 400) => Array.from({ length: n }, (_, i) => play(config, 1 + i * 7919, home, away));
const mean = (xs: number[]) => xs.reduce((x, y) => x + y, 0) / xs.length;
const goalDifference = (rs: ReturnType<typeof series>) => mean(rs.map(r => r.teams[0].goals - r.teams[1].goals));
const change = (t: Team, roster: (j: PlayerRecord) => Partial<PlayerRecord>, lineup: Partial<Lineup> = {}): Team =>
  ({ roster: t.roster.map(j => ({ ...j, ...roster(j) })), lineup: { ...t.lineup, ...lineup } });
/** The same team without anything that ESMS+ does not have. */
const plain = (t: Team): Team => ({
  roster: t.roster.map(({ side, dr, sp, dab, spab, ...j }) => j),
  lineup: { code: t.lineup.code, tactic: t.lineup.tactic, players: t.lineup.players.map(({ pos, name }) => ({ pos, name })), penaltyTaker: t.lineup.penaltyTaker, aggression: t.lineup.aggression, orders: [] },
});

test('with the switches off, the new data changes nothing', () => {
  const without = parseConfig(read('league.dat').split('\n').filter(l => !/^(Zones|Side_Factor|Set_Pieces|Dribbling|Age|Instructions|Training|AB_Dribble|AB_Set)/.test(l)).join('\n'));
  for (let seed = 1; seed <= 100; seed++) assert.deepEqual(play(base, seed), play(without, seed, plain(amb), plain(sto)));
});

test('rosters and lineups with the new data read back the same', () => {
  for (const t of [amb, sto]) {
    assert.deepEqual(parseRoster(writeRoster(t.roster)), t.roster);
    assert.deepEqual(parseLineup(writeLineup(t.lineup)), t.lineup);
    assert.equal(writeRoster(plain(t).roster).split('\r\n')[0].endsWith('Fit'), true);
  }
  assert.equal(amb.lineup.players[7].instruction, 'OUT');
  assert.throws(() => parseRoster(writeRoster(amb.roster).replace('LCR', 'LXR')), /Invalid side/);
});

test('invalid sides, instructions, takers and markers are reported', () => {
  const l = structuredClone(amb.lineup);
  l.players[1].side = 'X' as never; l.players[2].instruction = 'UP' as never; l.cornerTaker = 'Nobody'; l.marking = { marker: 'Bassimbo', target: 'Cardemil' };
  l.orders = [{ type: 'CHANGEPOS', player: 3, pos: 'MF:Q', conditions: [{ type: 'MIN', operator: '=', value: 60 }] }];
  assert.equal(validateLineup(l, amb.roster, base, en).length, 5);
});

test('goals, shots, tackles and cards stay close to those of ESMS+', () => {
  const of = (config: Config) => {
    const ts = series(config, amb, sto, 800).flatMap(r => r.teams);
    return [ts.map(t => t.goals), ts.map(t => t.attempts), ts.map(t => t.tackles), ts.map(t => t.yellowCards)].map(mean);
  };
  const before = of(base), now = of(all);
  before.forEach((x, i) => assert.ok(Math.abs(now[i] / x - 1) < 0.1, `${i}: ${x} -> ${now[i]}`));
});

test('Zones: attacks go where the players are, and playing out of side costs', () => {
  const c = extend(base, ['Zones']), left = structuredClone(amb);
  left.lineup.players.forEach(j => { if (['MF', 'FW'].includes(j.pos)) j.side = 'L'; });
  left.roster.forEach(j => { j.side = 'LCR'; });
  const zones = series(c, left, sto, 200).map(r => r.teams[0].zones!);
  assert.ok(mean(zones.map(z => z.L)) > 2 * mean(zones.map(z => z.R)));
  const wrong = change(amb, j => ({ side: j.name === 'Ostrel' ? 'C' : 'R' }));
  assert.ok(goalDifference(series(c, wrong, sto)) < goalDifference(series(c, change(amb, () => ({ side: 'LCR' })), sto)) - 0.3);
  const goal = series(c, amb, sto, 20).flatMap(r => r.events).find(e => e.type === 'goal' && e.zone);
  assert.ok(goal);
});

test('Set_Pieces: the chosen taker takes the corners, and a bad one is noticed', () => {
  const c = extend(base, ['Set_Pieces']), rs = series(c, amb, sto, 60);
  const takers = rs.flatMap(r => [...r.teams[0].players].filter(p => p.spab).map(p => p.name));
  assert.ok(takers.filter(n => n === 'Lindqvarn').length > takers.length * 0.8);
  assert.ok(goalDifference(series(c, change(amb, () => ({ sp: 20 })), sto, 800)) > goalDifference(series(c, change(amb, () => ({ sp: 1 })), sto, 800)));
});

test('Dribbling: good dribblers get past more often', () => {
  const c = extend(base, ['Dribbling']), rate = (dr: number) => {
    const ps = series(c, change(amb, () => ({ dr })), sto, 100).flatMap(r => r.teams[0].players);
    return mean(ps.map(p => p.dribblesWon!)) / mean(ps.map(p => p.dribbles!));
  };
  assert.ok(rate(18) > rate(6) + 0.3);
});

test('Age: veterans finish more tired', () => {
  const c = extend(base, ['Age']), fitness = (age: number) => mean(series(c, change(amb, () => ({ age })), sto, 20).flatMap(r => r.teams[0].players.filter(p => p.minutes >= 90 && p.pos !== 'GK').map(p => p.fitness)));
  assert.equal(fitness(20), fitness(29));
  assert.ok(fitness(35) < fitness(29) - 3);
});

test('Instructions: OFF gives more goals at both ends, DEF fewer', () => {
  const c = extend(base, ['Instructions']), goals = (instruction?: 'OFF' | 'DEF') => {
    const t = { roster: amb.roster, lineup: { ...amb.lineup, marking: undefined, players: amb.lineup.players.map(j => ({ ...j, instruction: j.pos === 'GK' ? undefined : instruction })) } };
    return mean(series(c, t, sto).map(r => r.teams[0].goals + r.teams[1].goals));
  };
  assert.ok(goals('OFF') > goals() + 0.3);
  assert.ok(goals('DEF') < goals() - 0.3);
});

test('Man marking: it is told once and the target takes part less', () => {
  const c = extend(base, ['Instructions']), free = { ...amb, lineup: { ...amb.lineup, marking: undefined } };
  const passes = (rs: ReturnType<typeof series>) => mean(rs.map(r => r.teams[1].players.find(p => p.name === 'Cardemil')!.keyPasses));
  const marked = series(c, amb, sto);
  assert.ok(passes(marked) < passes(series(c, free, sto)) * 0.9);
  for (const r of marked) assert.ok(r.events.filter(e => e.type === 'marking').length <= 1);
  assert.ok(marked.some(r => r.events.some(e => e.type === 'marking' && e.player === 'Pellworth' && e.other === 'Cardemil')));
});

test('everything on: 300 matches without marks in the commentary, and the same seed gives the same match', () => {
  const es = parsePhrases(read('phrases.es.dat'));
  for (let seed = 1; seed <= 300; seed++) {
    const input = { config: all, tactics, home: amb, away: sto, seed, extraTime: true, date: new Date(2026, 0, 1) };
    const a = playMatch({ ...input, phrases }), b = playMatch({ ...input, phrases: es });
    assert.deepEqual(b.events, a.events, `seed ${seed}`);
    for (const r of [a, b]) assert.doesNotMatch(r.commentary, /<\w+>|%[sd]|undefined|NaN/, `seed ${seed}`);
  }
});

test('the updater raises dribbling and set pieces, only for those who have them', () => {
  const r = play(all, 7), stats = r.teams[0].players.map(p => ({ ...p, dab: 800, spab: 800 }));
  const { roster, changes } = updateRoster(amb.roster, stats, all, 1);
  assert.equal(roster[5].dr, amb.roster[5].dr! + 1);
  assert.equal(roster[5].sp, amb.roster[5].sp! + 1);
  assert.ok(changes.some(c => c.type === 'up' && c.detail === 'dr'));
  assert.equal(updateRoster(plain(amb).roster, stats, all, 1).roster[5].dr, undefined);
});

test('training: young players and those who play learn more; it does nothing without its switch', () => {
  const minutes = Object.fromEntries(amb.roster.map(j => [j.name, 90])), points = (r: PlayerRecord[], name: string) => { const j = r.find(x => x.name === name)!; return j.ps * 999 + j.pab; };
  const gain = (name: string, age: number, min: number, config = all) => {
    const roster = amb.roster.map(j => ({ ...j, age }));
    return points(trainRoster(roster, { skill: 'ps', minutes: { ...minutes, [name]: min } }, config).roster, name) - points(roster, name);
  };
  assert.ok(gain('Marrodan', 18, 90) > gain('Marrodan', 28, 90));
  assert.ok(gain('Marrodan', 28, 90) > gain('Marrodan', 28, 0) && gain('Marrodan', 28, 0) > 0);
  assert.equal(gain('Marrodan', 18, 90, base), 0);
  const old = trainRoster(amb.roster.map(j => ({ ...j, age: 35 })), { skill: 'ps', minutes }, all).roster[3];
  assert.ok(old.tab < 300 && old.pab > 300);
  let r = amb.roster.map(j => ({ ...j, age: 20 })), weeks = 0;
  while (r[7].ps === amb.roster[7].ps) { r = trainRoster(r, { skill: 'ps', minutes }, all).roster; weeks++; }
  assert.ok(weeks > 5 && weeks < 25, `${weeks} weeks`);
});

test('replacements: the marker is replaced and a missing taker is left to the engine', () => {
  const roster = amb.roster.map(j => ({ ...j, inj: ['Lindqvarn', 'Pellworth'].includes(j.name) ? 1 : 0 }));
  const { lineup, changes } = replaceUnavailable(amb.lineup, roster);
  assert.equal(lineup.cornerTaker, undefined);
  assert.equal(lineup.marking!.marker, changes.find(c => c.playerOut === 'Pellworth')!.playerIn);
  assert.deepEqual(validateLineup(lineup, roster, base, en), []);
});
