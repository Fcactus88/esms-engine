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

test('the seven new tactic variants validate and play cleanly', () => {
  const variants = ['B', 'F', 'G', 'K', 'S', 'V', 'W'];
  for (const t of variants) {
    const h = { roster: home.roster, lineup: { ...home.lineup, tactic: t } };
    const a = { roster: away.roster, lineup: { ...away.lineup, tactic: t } };
    assert.deepEqual(validateLineup(h.lineup, h.roster, config, en), [], t);
    const r = playMatch({ config, tactics, phrases: phrases.en, home: h, away: a, seed: 42, date: new Date(2026, 0, 1) });
    assert.doesNotMatch(r.commentary, /<\w+>|%[sd]|undefined|NaN/, t);
    assert.deepEqual(r.warnings, [], t);
  }
  const switching = {
    roster: home.roster,
    lineup: { ...home.lineup, tactic: 'B', orders: [{ type: 'TACTIC' as const, tactic: 'G', conditions: [{ type: 'MIN' as const, operator: '>=', value: 60 }] }] },
  };
  assert.deepEqual(validateLineup(switching.lineup, switching.roster, config, en), []);
  const r = playMatch({ config, tactics, phrases: phrases.en, home: switching, away, seed: 7, date: new Date(2026, 0, 1) });
  assert.ok(r.events.some(e => e.type === 'tactic' && e.detail === 'G'));
});

test('older 8-tactic files still load, reject partial new tactics and error on missing ones', () => {
  const v1Text = readFileSync(join(import.meta.dirname, 'v1/tactics.dat'), 'utf8');
  const v1Tactics = parseTactics(v1Text);
  const classic = playMatch({ config, tactics: v1Tactics, phrases: phrases.en, home, away, seed: 1003, date: new Date(2026, 0, 1) });
  assert.equal(classic.commentary, play(1003).commentary);
  const missing = { roster: home.roster, lineup: { ...home.lineup, tactic: 'G' } };
  assert.throws(() => playMatch({ config, tactics: v1Tactics, phrases: phrases.en, home: missing, away, seed: 1 }), /tactic G is not defined in tactics\.dat/);
  // Also when it would only be used later, or never: the error comes before the match starts.
  const order = { type: 'TACTIC' as const, tactic: 'G', conditions: [{ type: 'SCORE' as const, operator: '>=', value: 90 }] };
  const later = { roster: away.roster, lineup: { ...away.lineup, orders: [order] } };
  assert.throws(() => playMatch({ config, tactics: v1Tactics, phrases: phrases.en, home, away: later, seed: 1 }), /tactic G is not defined in tactics\.dat/);
  const paused = { ...config, values: { ...config.values, Half_Time: '1' } };
  assert.throws(() => playMatch({ config: paused, tactics: v1Tactics, phrases: phrases.en, home, away, seed: 1, halfTime: [undefined, { tactic: 'G' }] }), /tactic G is not defined in tactics\.dat/);
  assert.throws(() => parseTactics(`${v1Text}\nB:DF [1.20, 0.30, 0.00]\n`), /tactics\.dat is incomplete/);
});
