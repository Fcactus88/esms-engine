// With the additions off, matches must be those of version 1.0.0. If this fails, something changed the original match: see docs/development.md.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as engine from '../src/index.ts';
// @ts-ignore: plain JavaScript, so that it can also run with the code of 1.0.0
import { COUNT, createPlayer, fingerprints } from './v1/cases.js';

const expected: string[] = fingerprints();
const different = (play: (i: number) => string) => expected.flatMap((f, i) => (play(i) === f ? [] : [i]));

test(`${COUNT} matches are the same as in version 1.0.0`, () => {
  assert.equal(expected.length, COUNT);
  assert.deepEqual(different(createPlayer(engine)), []);
});

test('the classic mode plays like 1.0.0, whatever was on before and even with the new data', () => {
  const play = createPlayer(engine, (input: engine.MatchInput) => {
    for (const { roster, lineup } of [input.home, input.away]) {
      roster.forEach((j, n) => Object.assign(j, { side: 'LCR'[n % 3], dr: 1 + n, sp: 20 - n, he: 5 + n, dab: 300, spab: 300, hab: 300 }));
      lineup.players.forEach((j, n) => { if (n) { j.side = (['L', 'C', 'R'] as const)[n % 3]; j.instruction = (['OFF', 'DEF', 'IN', 'OUT'] as const)[n % 4]; } });
      lineup.cornerTaker = lineup.players[5].name;
    }
    input.home.lineup.marking = { marker: input.home.lineup.players[2].name, target: input.away.lineup.players[10].name };
    const everything = engine.withMode(input.config, 'extended');
    everything.values.Pressing_Level = '5';
    return { ...input, config: engine.withMode(everything, 'classic'), referee: { name: 'Strict', strictness: 20 } };
  });
  assert.deepEqual(different(play), []);
});

test('modes: classic and extended are recognised, and anything in between is custom', () => {
  const base = engine.parseConfig('Home_Bonus = 250\nSkill_Scale = 100'), before = structuredClone(base);
  const classic = engine.withMode(base, 'classic'), extended = engine.withMode(base, 'extended');
  assert.deepEqual(base, before);
  assert.equal(engine.modeOf(base), 'classic');
  assert.equal(engine.modeOf(classic), 'classic');
  assert.equal(engine.modeOf(extended), 'extended');
  assert.equal(engine.modeOf(engine.extend(base)), 'extended');
  assert.equal(engine.modeOf(engine.extend(base, ['Zones', 'Heading'])), 'custom');
  assert.equal(engine.modeOf({ ...extended, values: { ...extended.values, Side_Level: '4' } }), 'custom');
  // The rules of the competition and the scale of the rosters are not part of the mode.
  for (const c of [classic, extended]) assert.deepEqual([c.values.Home_Bonus, c.values.Skill_Scale], ['250', '100']);
  assert.deepEqual([classic.values.Half_Time, extended.values.Half_Time], ['0', '1']);
});
