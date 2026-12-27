// The data that comes with the engine: phrases, sample teams and a match that must not change by accident.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { DATA_DIR } from '../src/data-dir.ts';
import { en, es, num, parseConfig, parseLineup, parsePhrases, parseRoster, parseTactics, playMatch, summarize, updateRoster, validateLineup } from '../src/index.ts';

const read = (...f: string[]) => readFileSync(join(DATA_DIR, ...f), 'utf8').replaceAll('\r\n', '\n');
const config = parseConfig(read('league.dat')), tactics = parseTactics(read('tactics.dat'));
const phrases = { en: parsePhrases(read('phrases.en.dat')), es: parsePhrases(read('phrases.es.dat')) };
const team = (c: string) => ({ roster: parseRoster(read('teams', `${c}.txt`)), lineup: parseLineup(read('teams', `${c}sht.txt`), num(config, 'Bench_Size', 5)) });
const home = team('amb'), away = team('sto');
const play = (seed: number, lang: 'en' | 'es' = 'en', extraTime = false) =>
  playMatch({ config, tactics, phrases: phrases[lang], home, away, seed, extraTime, date: new Date(2026, 0, 1) });
const placeholders = (f: string) => (f.match(/%-?\d*[sd]/g) ?? []).join(' ');

test('the sample teams are valid', () => {
  for (const t of [home, away]) assert.deepEqual(validateLineup(t.lineup, t.roster, config, en), []);
});

test('both languages have the same events, variants and placeholders', () => {
  assert.deepEqual([...phrases.es.keys()].sort(), [...phrases.en.keys()].sort());
  for (const [event, list] of phrases.en) assert.deepEqual(phrases.es.get(event)!.map(placeholders), list.map(placeholders), event);
});

test('there are phrases for every event the engine tells', () => {
  const source = readFileSync(join(import.meta.dirname, '../src/match.ts'), 'utf8');
  const used = new Set([...source.matchAll(/(?:\bcom|\brow)\('([A-Z0-9_]+)'|\bsay\([^,]+, '([A-Z0-9_]+)'|\bwithPlay\('([A-Z]+)'/g)].map(m => m[1] ?? m[2] ?? m[3]));
  assert.ok(used.size > 80);
  assert.deepEqual([...used].filter(e => !phrases.en.has(e)), []);
});

test('300 matches: no marks left in the commentary, and the same match in both languages', () => {
  const seen = new Set<string>();
  for (let seed = 1; seed <= 300; seed++) {
    const a = play(seed, 'en', true), b = play(seed, 'es', true);
    assert.deepEqual(b.events, a.events, `seed ${seed}`);
    assert.equal(b.stt, a.stt);
    for (const r of [a, b]) {
      assert.doesNotMatch(r.commentary, /<\w+>|%[sd]|undefined|NaN/, `seed ${seed}`);
      assert.deepEqual(r.warnings.filter(w => w.includes('phrase')), []);
    }
    for (const l of [en, es]) assert.ok(summarize(a, l).every(x => x.text && !/undefined|NaN/.test(x.text)));
    for (const e of a.events) seen.add(e.type);
    updateRoster(home.roster, a.teams[0].players, config, seed);
  }
  for (const e of ['goal', 'red', 'yellow', 'injury', 'substitution', 'penalty-goal', 'own-goal']) assert.ok(seen.has(e as never), e);
});

test('seed 1003 always gives the same match', () => {
  const expected = readFileSync(join(import.meta.dirname, 'expected/amb-sto-1003.txt'), 'utf8').replaceAll('\r\n', '\n');
  assert.equal(play(1003).commentary, expected);
});
