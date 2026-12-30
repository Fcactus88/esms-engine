// npm run lab -- [case...] [--home=changes] [--away=changes] [--set=values] [--vs=values] [--strength=%] [--matches=2000]
// How to use it, in docs/development.md.
import { parseArgs } from 'node:util';
import { CASES, mean, parseValues, prepare, run, type Case, type Sums } from './lab.ts';

try {
  const text = { type: 'string' } as const;
  const { values: o, positionals } = parseArgs({ allowPositionals: true, options: { home: text, away: text, set: text, vs: text, strength: text, matches: text } });
  const whole = (name: 'strength' | 'matches', fallback: number) => {
    const n = Number(o[name] ?? fallback);
    if (!Number.isInteger(n) || n < 1) throw new Error(`--${name} needs a whole number, from 1`);
    return n;
  };
  const matches = whole('matches', 2000), strength = whole('strength', 100), values = parseValues(o.set), versus = o.vs === undefined ? undefined : parseValues(o.vs);
  const custom = o.home !== undefined || o.away !== undefined, names = positionals.length ? positionals : custom ? [] : Object.keys(CASES);
  const cases: [string, Case][] = names.map(n => { if (!Object.hasOwn(CASES, n)) throw new Error(`Unknown case: ${n}. There are: ${Object.keys(CASES).join(', ')}`); return [n, CASES[n]]; });
  if (custom) cases.push(['custom', { home: o.home, away: o.away }]);
  // Before starting the threads, so that a mistake is told clearly.
  for (const [, c] of cases) for (const v of [values, versus]) if (v) prepare(c, v, strength);

  const started = performance.now(), results = await run(cases.map(([, c]) => ({ case: c, values, versus, strength })), matches);
  const f = (v: number, digits = 2) => (Math.abs(v) < 0.5 / 10 ** digits ? 0 : v).toFixed(digits), shown = (s: Sums, k: 'effect' | 'goals') => { const { value, margin } = mean(s, k); return `${k === 'effect' && value > 0 ? '+' : ''}${f(value)} ±${f(margin)}`; };
  const row = (s: Sums) => ({ effect: shown(s, 'effect'), 'W/D/L %': [s.wins, s.draws, s.matches - s.wins - s.draws].map(x => f(x / s.matches * 100, 0)).join('/'), goals: shown(s, 'goals'), ...Object.fromEntries((['shots', 'fouls', 'yellows', 'reds'] as const).map(k => [k, f(s[k] / s.matches)])) });
  const table: Record<string, object> = {};
  cases.forEach(([name, c], i) => {
    const { now, before, change, hash } = results[i], off = (v: typeof values) => c.needs?.some(k => !Number(v[k])) ? ' (off)' : '';
    table[name + off(values)] = { ...row(now), hash: hash.slice(0, 12) };
    if (!before || !change) return;
    table[`${name}, vs${off(versus!)}`] = row(before);
    table[`${name}, change`] = { effect: shown(change, 'effect'), goals: `${change.goals > 0 ? '+' : ''}${shown(change, 'goals')}`, ...Object.fromEntries((['shots', 'fouls', 'yellows', 'reds'] as const).map(k => [k, f(change[k] / change.matches)])) };
  });
  console.table(table);
  console.log(`${matches} matches per case in ${f((performance.now() - started) / 1000, 1)} s. effect: goals of difference in favour of the team that changes, on neutral ground.`);
} catch (e) { console.error((e as Error).message); process.exitCode = 1; }
