// The laboratory (lab/): that it measures what it says. It is not part of the library.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CASES, change, mean, parseValues, play, prepare, run } from '../lab/lab.ts';

const hashed = (values: string, name = 'sample') => play({ case: CASES[name], values: parseValues(values), from: 0, count: 5 }).hash;

test('every case can be played, on both scales and with weak teams', () => {
  for (const c of Object.values(CASES)) for (const v of ['', 'classic', 'Skill_Scale=100']) for (const strength of [100, 40]) assert.equal(play({ case: c, values: parseValues(v), strength, from: 0, count: 2 }).now.matches, 2);
});

test('sharing the matches out among threads gives the same as playing them in a row', async () => {
  const task = { case: CASES.crowding, values: parseValues('Crowding_Level=5'), versus: parseValues() };
  const [shared] = await run([task], 250), row = play({ ...task, from: 0, count: 250 });
  assert.deepEqual([shared.now, shared.before, shared.change], [row.now, row.before, row.change]);
});

test('against the same values there is no change, and the hash tells different matches apart', () => {
  const { change: same } = play({ case: CASES.heading, values: parseValues(), versus: parseValues('extended'), from: 0, count: 20 });
  assert.deepEqual([mean(same!, 'effect'), mean(same!, 'goals')], [{ value: 0, margin: 0 }, { value: 0, margin: 0 }]);
  assert.equal(hashed(''), hashed(''));
  assert.notEqual(hashed(''), hashed('Heading=0'));
});

test('the changes written as text reach the team', () => {
  const { home, away } = prepare({ home: 'he=18:CB,FW; tk=+2; tactic=A; aggression=15; instruction=OFF:LB; order=TACTIC D IF MIN = 60', away: 'st=5:GK' }, parseValues());
  const of = (i: number) => home.roster.find(p => p.name === home.lineup.players[i].name)!;
  assert.deepEqual([2, 3, 9, 10].map(i => of(i).he), [18, 18, 18, 18]);
  assert.notEqual(of(1).he, 18);
  assert.equal(of(3).tk, away.roster.find(p => p.name === of(3).name)!.tk + 2);
  assert.deepEqual([home.lineup.tactic, home.lineup.aggression, home.lineup.players[4].instruction, home.lineup.orders.length], ['A', 15, 'OFF', 1]);
  assert.equal(away.roster.find(p => p.name === away.lineup.players[0].name)!.st, 5);
});

test('what is not understood is an error, not a match with nothing changed', () => {
  const { home, away } = prepare({}, parseValues());
  for (const x of ['he', 'xx=3', 'he=high', 'he=18:XX', 'he=18:AM', 'instruction=OFF', 'side=L', 'formation=GK CB', 'order=JUMP']) assert.throws(() => change(home, x, away), Error, x);
  for (const x of ['Headin=1', 'Heading', 'Heading=yes']) assert.throws(() => parseValues(x), Error, x);
  assert.throws(() => prepare({ home: 'tactic=Z' }, parseValues()));
});
