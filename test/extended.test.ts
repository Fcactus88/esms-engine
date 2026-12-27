// What is not in ESMS+: position names, zones, set pieces, dribbling, age, instructions, man marking, crowding, referees, heading, pressing, half-time and training.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { DATA_DIR } from '../src/data-dir.ts';
import {
  en, extend, headingOf, LEVELS, parseConfig, parseLineup, parsePhrases, parsePosition, parseRoster, parseTactics, scaleRoster, playFirstHalf, playMatch, replaceUnavailable, ROLES, roleOf, trainRoster, updateRoster,
  validateHalfTime, validateLineup, writeLineup, writePosition, writeRoster, type Config, type Lineup, type PlayerRecord,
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
  roster: t.roster.map(({ side, dr, sp, dab, spab, he, hab, ...j }) => j),
  lineup: { code: t.lineup.code, tactic: t.lineup.tactic, players: t.lineup.players.map(({ pos, name }) => ({ pos, name })), penaltyTaker: t.lineup.penaltyTaker, aggression: t.lineup.aggression, orders: [] },
});

test('with the switches off, the new data changes nothing', () => {
  const without = parseConfig(read('league.dat').split('\n').filter(l => !/^(Zones|Side_Factor|Set_Pieces|Dribbling|Age|Instructions|Training|Crowding|Referees|Heading|Pressing|Half_Time|AB_Dribble|AB_Set|AB_Header)/.test(l)).join('\n'));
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

test('positions are read with their usual names or with the short notation, and written with the names', () => {
  for (const [name, place] of Object.entries(ROLES)) {
    assert.deepEqual(parsePosition(name), place);
    assert.equal(writePosition(place), name);
    assert.equal(roleOf(place), name);
  }
  assert.deepEqual(parsePosition('DF:L:OFF'), parsePosition('LWB'));
  assert.deepEqual(parsePosition('LB:DEF'), { pos: 'DF', side: 'L', instruction: 'DEF' });
  assert.deepEqual(parsePosition('DF::OFF'), { pos: 'DF', instruction: 'OFF' });
  for (const x of ['GK', 'DF', 'DF::OFF', 'AM:L', 'AM:L:IN', 'LB:DEF', 'ST:OFF', 'CB:OUT']) assert.equal(writePosition(parsePosition(x)), x);
  // Orders use them too.
  const order = (pos: string) => ({ ...amb, lineup: { ...amb.lineup, orders: [{ type: 'CHANGEPOS' as const, player: 8, pos, conditions: [{ type: 'MIN' as const, operator: '=', value: 30 }] }] } });
  assert.deepEqual(validateLineup(order('LW').lineup, amb.roster, base, en), []);
  for (let seed = 1; seed <= 20; seed++) assert.deepEqual(play(all, seed, order('LW')), play(all, seed, order('FW:L')));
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

test('Heading: good headers score more and good defenders concede less; without the skill, it comes from the others', () => {
  const c = extend(base, ['Heading']), rs = series(c, amb, sto, 300), players = rs.flatMap(r => r.teams.flatMap(t => t.players));
  const headed = players.reduce((s, p) => s + p.headedGoals!, 0), goals = rs.reduce((s, r) => s + r.teams[0].goals + r.teams[1].goals, 0);
  assert.ok(headed > goals * 0.1 && headed < goals * 0.3, `${headed} of ${goals}`);
  assert.equal(rs.flatMap(r => r.events).filter(e => e.type === 'goal' && e.header).length, headed);
  assert.ok(goalDifference(series(all, change(amb, () => ({ he: 18 })), change(amb, () => ({ he: 1 })), 800)) > 0.25);
  assert.equal(play(base, 1).teams[0].players[0].headers, undefined);
  assert.deepEqual([[18, 3], [1, 18], [10, 10]].map(([tk, sh]) => headingOf({ ...plain(amb).roster[1], tk, sh })), [13, 12, 10]);
  const old = parseRoster(writeRoster(amb.roster.map(({ he, hab, ...j }) => j)));
  assert.deepEqual([old[1].he, old[1].dr], [undefined, amb.roster[1].dr], 'rosters without heading keep their columns');
  const { roster } = updateRoster(amb.roster, play(c, 7).teams[0].players.map(p => ({ ...p, hab: 800 })), c, 1);
  assert.equal(roster[5].he, amb.roster[5].he! + 1);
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

test('Crowding: a third player in the middle of a line gets in the way, and only with Zones', () => {
  const shape = (line: string): Team => {
    const places = line.split(' ').map(parsePosition);
    return { roster: amb.roster.map(j => ({ ...j, side: 'LCR' })), lineup: { ...amb.lineup, marking: undefined, orders: [], players: amb.lineup.players.map(({ name, pos }, i) => ({ name, ...(places[i] ?? { pos }) })) } };
  };
  const wide = shape('GK RB CB CB LB CM CM LM RM ST ST'), narrow = shape('GK CB CB CB CB CM CM CM CM ST ST'), on = extend(base, ['Zones', 'Crowding']), off = extend(base, ['Zones']);
  for (let seed = 1; seed <= 30; seed++) {
    assert.deepEqual(play(on, seed, wide, wide), play(off, seed, wide, wide));
    assert.deepEqual(play(extend(base, ['Crowding']), seed, narrow), play(base, seed, narrow));
  }
  // The default loss costs a quarter of a goal, too little to be seen in a short series.
  const heavy = { ...on, values: { ...on.values, Crowding_Loss: '10' } };
  assert.ok(goalDifference(series(heavy, narrow, wide)) < goalDifference(series(off, narrow, wide)) - 0.3);
});

test('Referees: a strict one books more, an average one changes nothing', () => {
  const c = extend(base, ['Referees']), at = (strictness: number, seed: number) => playMatch({ config: c, tactics, phrases, home: amb, away: sto, seed, neutral: true, date: new Date(2026, 0, 1), referee: { name: 'The Referee', strictness } });
  const yellows = (strictness: number) => mean(Array.from({ length: 400 }, (_, i) => at(strictness, 1 + i * 7919).teams[0].yellowCards));
  assert.ok(yellows(20) > yellows(10) * 1.3 && yellows(10) > yellows(1) * 1.3);
  for (let seed = 1; seed <= 30; seed++) assert.deepEqual(at(10, seed), play(base, seed));
});

test('Levels: 3 is the usual strength, and more level means more effect', () => {
  const levels = (n: number) => ({ ...all, values: { ...all.values, ...Object.fromEntries(Object.keys(LEVELS).map(k => [k, String(n)])) } });
  for (let seed = 1; seed <= 40; seed++) assert.deepEqual(play(levels(3), seed), play(all, seed));
  for (const factors of Object.values(LEVELS)) {
    assert.equal(factors[2], 1);
    assert.ok(factors.every((x, i) => i === 0 || x > factors[i - 1]));
  }
  const wrong = change(amb, () => ({ side: 'R' }), { marking: undefined }), at = (n: number) => goalDifference(series(levels(n), wrong, change(amb, () => ({ side: 'LCR' }), { marking: undefined }), 300));
  assert.ok(at(5) < at(1) - 0.5);
  // Out of range counts as the nearest one.
  assert.deepEqual(play(levels(9), 1), play(levels(5), 1));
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

// ---------- Skill_Scale ----------

const onHundred = (c: Config): Config => ({ ...c, values: { ...c.values, Skill_Scale: '100' } });
const SKILLS = ['st', 'tk', 'ps', 'sh', 'dr', 'sp', 'he'] as const;
const eachSkill = (f: (v: number) => number) => (j: PlayerRecord) => Object.fromEntries(SKILLS.map(k => [k, f(j[k]!)]));

test('Skill_Scale: with every skill times five, the match is the same as on the usual scale, with everything on or off', () => {
  const [home, away] = [amb, sto].map(t => change(t, eachSkill(v => v * 5)));
  const same = (r: ReturnType<typeof play>, unit: number) => ({
    events: r.events, teams: r.teams.map(t => ({ ...t, players: t.players.map(j => ({ ...j, kab: j.kab * unit, tab: j.tab * unit, pab: j.pab * unit, sab: j.sab * unit, dab: j.dab! * unit, spab: j.spab! * unit, hab: j.hab! * unit })) })),
  });
  for (const c of [base, all]) for (let seed = 1; seed <= 60; seed++) assert.deepEqual(same(play(onHundred(c), seed, home, away), 1), same(play(c, seed), 5));
});

test('Skill_Scale: every point counts, 89 is better than 85', () => {
  const [good, bad] = [89, 85].map(v => change(amb, eachSkill(() => v)));
  const d = goalDifference(series(onHundred(base), good, bad, 1500));
  assert.ok(d > 0.2 && d < 0.7, String(d));
});

test('scaleRoster keeps the progress of each player and stays within the scale', () => {
  const [j] = scaleRoster([{ ...amb.roster[0], st: 17, kab: 440, tk: 1, tab: 1, sh: 20, sab: 900, ps: -3 }], 20, 100);
  assert.deepEqual([j.st, j.kab, j.tk, j.sh, j.sab, j.ps, j.pab], [87, 202, 5, 100, 999, 1, 1]);
  const roster = [{ ...j, st: 100, tk: 100, ps: 100, sh: 100 }], [r] = parseRoster(writeRoster(roster));
  assert.deepEqual([r.st, r.tk, r.ps, r.sh], [100, 100, 100, 100], 'three digits do not run together');
});

test('Skill_Scale: the updater takes several points at once and does not leave the scale', () => {
  const c = onHundred(base), [record] = plain(amb).roster, [stats] = play(c, 1).teams[0].players;
  const after = (st: number, kab: number, gain: number) => {
    const r = updateRoster([{ ...record, st, kab }], [{ ...stats, name: record.name, kab: gain }], c, 1);
    return [r.roster[0].st, r.roster[0].kab, r.changes.filter(x => x.detail === 'st').map(x => x.type).join()];
  };
  assert.deepEqual(after(85, 500, 2000), [87, 502, 'up']);
  assert.deepEqual(after(85, 500, -1000), [84, 499, 'down']);
  assert.deepEqual(after(100, 900, 500), [100, 999, '']);
  assert.deepEqual(after(1, 10, -500), [1, 1, '']);
});

// ---------- Pressing ----------

test('Pressing: playing hard cuts more plays, at the price of cards and tiredness; without the switch, it does not', () => {
  const of = (c: Config, aggression: number) => {
    const rs = series(c, change(amb, () => ({ ag: 25 }), { aggression, orders: [] }), change(sto, () => ({ ag: 25 })), 1200), us = rs.map(r => r.teams[0]);
    return { conceded: mean(rs.map(r => r.teams[1].goals)), cards: mean(us.map(t => t.yellowCards)), fitness: mean(us.flatMap(t => t.players.filter(p => p.minutes >= 90 && p.pos !== 'GK').map(p => p.fitness))) };
  };
  const c = extend(base, ['Pressing']), soft = of(c, 1), hard = of(c, 20);
  assert.ok(hard.conceded < soft.conceded - 0.05, `${soft.conceded} -> ${hard.conceded}`);
  assert.ok(hard.cards > soft.cards && hard.fitness < soft.fitness - 1);
  assert.ok(Math.abs(of(base, 20).fitness - of(base, 1).fitness) < 1);
});

// ---------- Half-time ----------

const paused = { ...all, values: { ...all.values, Half_Time: '1' } };
const input = (seed: number, home = amb, away = sto) => ({ config: paused, tactics, phrases, home, away, seed, date: new Date(2026, 0, 1) });

test('Half_Time: the first half is the same as in the whole match, and without changes the match does not change', () => {
  for (let seed = 1; seed <= 200; seed++) {
    const first = playFirstHalf(input(seed)), whole = playMatch(input(seed));
    const changed = playMatch({ ...input(seed), halfTime: [{ tactic: 'A', aggression: 20, substitutions: [{ playerOut: first.teams[0].players.findLast(j => j.status === 'playing')!.name, playerIn: 'Nyholt' }] }, undefined] });
    for (const r of [whole, changed]) {
      assert.deepEqual(r.events.slice(0, first.events.length), first.events);
      assert.ok(r.commentary.startsWith(first.commentary));
      assert.deepEqual(r.teams.map(t => t.halfTimeGoals), first.teams.map(t => t.goals));
    }
    assert.equal(first.events.at(-1)!.type, 'half-time');
    assert.deepEqual(playMatch({ ...input(seed), halfTime: [{}, undefined] }), whole);
    assert.deepEqual(changed.events.slice(first.events.length).slice(0, 2).map(e => [e.type, e.minute, e.team]), [['substitution', 46, 0], ['tactic', 46, 0]]);
    assert.ok(!JSON.stringify(first).includes('seed'));
  }
});

test('Half_Time: positions, goalkeeper and orders', () => {
  const orders = [{ type: 'TACTIC' as const, tactic: 'A', conditions: [{ type: 'MIN' as const, operator: '>=', value: 46 }] }], home = change(amb, () => ({}), { orders });
  const r = playMatch({ ...input(3, home), halfTime: [{ tactic: 'D', cancelOrders: true, positions: [{ player: 'Kovatrel', pos: 'CAM' }], substitutions: [{ playerOut: 'Ostrel', playerIn: 'Whitlam' }] }, undefined] });
  const late = r.events.slice(r.events.findIndex(e => e.type === 'half-time'));
  assert.deepEqual(late.filter(e => e.team === 0 && e.type === 'tactic').map(e => e.detail), ['D']);
  assert.ok(late.some(e => e.type === 'position' && e.player === 'Kovatrel' && e.detail === 'AM'));
  const keepers = r.teams[0].players.filter(j => ['Ostrel', 'Whitlam'].includes(j.name));
  assert.ok(keepers.every(j => j.minutes > 0) && keepers[0].minutes + keepers[1].minutes === r.teams[1].players.find(j => j.name === sto.lineup.players[0].name)!.minutes);
});

test('Half_Time: wrong changes are reported and never played; without the switch there is no pause', () => {
  const [t] = playFirstHalf(input(1)).teams, bad = (c: Parameters<typeof validateHalfTime>[1]) => validateHalfTime(t, c, paused).length;
  assert.equal(bad({}), 0);
  assert.equal(bad({ tactic: 'Z', aggression: 21 }), 2);
  assert.equal(bad({ substitutions: [{ playerOut: 'Whitlam', playerIn: 'Nyholt' }, { playerOut: 'Kovatrel', playerIn: 'Bassimbo' }] }), 2);
  assert.equal(bad({ substitutions: [{ playerOut: 'Kovatrel', playerIn: 'Nyholt' }, { playerOut: 'Nyholt', playerIn: 'Saltoro' }] }), 1 + 0, 'a substitute does not go off again');
  assert.equal(bad({ substitutions: ['Kovatrel', 'Bassimbo', 'Jesprit', 'Marrodan'].map((playerOut, i) => ({ playerOut, playerIn: ['Nyholt', 'Saltoro', 'Ederwyn', 'Corvane'][i] })) }), 1);
  assert.equal(bad({ positions: [{ player: 'Ostrel', pos: 'ST' }] }), 1, 'nobody in goal');
  assert.equal(bad({ positions: [{ player: 'Kovatrel', pos: 'CB' }, { player: 'Bassimbo', pos: 'CB' }] }), 2, 'too many defenders and no forwards');
  assert.throws(() => playMatch({ ...input(1), halfTime: [{ tactic: 'Z' }, undefined] }), /Unknown tactic/);
  assert.throws(() => playFirstHalf({ ...input(1), config: all }), /Half_Time is off/);
  assert.throws(() => playMatch({ ...input(1), config: all, halfTime: [{}, undefined] }), /Half_Time is off/);
});
