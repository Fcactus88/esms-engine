// The 20 reference matches played by the original ESMS.exe must come out identical.
// They are not in the repository (unclear licence): without them these tests are skipped.
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { compare } from '../src/compare.ts';
import { updateRoster } from '../src/updater.ts';
import { writeLineup, parseLineup, parseConfig, parseRoster, writeRoster } from '../src/data.ts';
import { summarize } from '../src/summary.ts';

const root = join(import.meta.dirname, 'matches'), present = existsSync(root);
const matches = present ? readdirSync(root, { withFileTypes: true }).filter(d => d.isDirectory()).map(d => d.name) : [];
for (const d of matches) test(`same as the original: ${d}`, () => {
  const c = compare(join(root, d), d);
  assert.equal(c.status, 'same', c.detail);
  const f = summarize(c.result);
  assert.ok(f.length >= 8 && f.every(x => x.text && !/undefined|NaN/.test(x.text)));
});

test('the updater leaves the rosters like Roster_Changer.exe', { skip: !present }, () => {
  const d = 'eur-mun-1000--actualizar', read = (f: string) => readFileSync(join(root, d, f), 'latin1'), config = parseConfig(read('league.dat'));
  for (const e of compare(join(root, d), d).result.teams) {
    const r = updateRoster(parseRoster(read(`${e.code}.antes`)), e.players, config, 1);
    assert.equal(writeRoster(r.roster), read(`${e.code}.txt`));
  }
});

test('a written lineup reads back the same', { skip: !present }, () => {
  for (const d of matches) {
    const a = parseLineup(readFileSync(join(root, d, 'eursht.txt'), 'latin1'));
    assert.deepEqual(parseLineup(writeLineup(a)), a);
  }
});
