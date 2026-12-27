// Checks the 80-bit arithmetic against exact integers (BigInt).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { toInt, divide, ext, atMost, multiply, subtract, add, type Ext } from '../src/ext.ts';

type Q = [bigint, bigint]; // exact fraction
const E = 1n << 300n;
function fromDouble(x: number): Q {
  let e = 0;
  while (!Number.isInteger(x)) { x *= 2; e++; }
  return [BigInt(x), 1n << BigInt(e)];
}
const plus = (a: Q, b: Q): Q => [a[0] * b[1] + b[0] * a[1], a[1] * b[1]];
const q = (x: Ext): Q => plus(fromDouble(x.h), fromDouble(x.l));
/** Exact rounding to n bits, ties to even. */
function round([n, d]: Q, bits: number): Q {
  if (n === 0n) return [0n, 1n];
  const neg = n < 0n;
  if (neg) n = -n;
  let num = n * E, exp = 0;
  const len = (num / d).toString(2).length - bits;
  exp = len;
  const div = d << BigInt(exp);
  let m = num / div;
  const r = num % div;
  if (r * 2n > div || (r * 2n === div && m & 1n)) m++;
  num = m << BigInt(exp);
  return [neg ? -num : num, E];
}
const same = (a: Q, b: Q) => a[0] * b[1] === b[0] * a[1];

test('operations match exact rounding', () => {
  let s = 12345;
  const r = () => (s = (Math.imul(s, 1103515245) + 12345) >>> 0) / 2 ** 32;
  const simple = () => ext([Math.floor(r() * 2000), Math.floor(r() * 2000) / 100, r() * 3, Math.fround(r() * 2), Math.floor(r() * 100) / 100][Math.floor(r() * 5)]);
  const ops: [string, (a: Ext, b: Ext) => Ext, (a: Q, b: Q) => Q][] = [
    ['add', add, plus], ['subtract', subtract, (a, b) => plus(a, [-b[0], b[1]])], ['multiply', multiply, (a, b) => [a[0] * b[0], a[1] * b[1]]],
    ['divide', divide, (a, b) => [a[0] * b[1], a[1] * b[0]]],
  ];
  for (let i = 0; i < 200000; i++) {
    let a = simple(), b = simple();
    if (r() < 0.6 && b.h) a = divide(a, b);
    if (r() < 0.3) b = multiply(b, simple());
    const [n, f, g] = ops[i % 4];
    if (n === 'divide' && b.h === 0) continue;
    const x = f(a, b), exact = round(g(q(a), q(b)), 64);
    assert.ok(same(q(x), exact), `${n} ${JSON.stringify([a, b, x])}`);
    assert.ok(same(fromDouble(x.h), round(exact, 53)), `double of ${n} ${JSON.stringify([a, b, x])}`);
    const [num, den] = q(x), t = Number(num / den);
    assert.equal(toInt(x), t);
    assert.equal(atMost(x, t), num <= BigInt(t) * den);
  }
});
