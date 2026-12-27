// ESMS engine. Port of ESMS+ (based on ESMS, (C) 1998-2005 Eli Bendersky). GPL v2 or later.
//
// 80-bit arithmetic (x87, 64-bit mantissa) on top of JavaScript doubles.
// The original engine computes this way, and a result that lands right on an integer can change the whole match.
// An extended number is the exact sum h + l, where h is the nearest double.

export type Ext = { h: number; l: number };

const f64 = new Float64Array(1);
const u32 = new Uint32Array(f64.buffer);
const SPLITTER = 134217729; // 2^27 + 1

function ulp(x: number): number {
  f64[0] = x;
  const e = (u32[1] >>> 20) & 0x7ff;
  return e === 0 ? Number.MIN_VALUE : 2 ** (e - 1075);
}

/** Rounds a + b to a 64-bit mantissa. If b is approximate and too close to a tie to decide, returns null. */
function round(a: number, b: number, exact: boolean): Ext | null {
  const h = a + b, bb = h - a, l = a - (h - bb) + (b - bb);
  if (l === 0 || !Number.isFinite(h)) return { h, l: 0 };
  let u = ulp(h) / 2048;
  if (u32[0] === 0 && (u32[1] & 0xfffff) === 0 && h > 0 !== l > 0) u /= 2;
  const x = l / u, s = Math.floor(x), d = x - s;
  if (!exact && Math.abs(d - 0.5) < 1e-6) return null;
  return renormalize(h, (d < 0.5 || (d === 0.5 && s % 2 === 0) ? s : s + 1) * u);
}

/** After rounding to 64 bits, h may be left on a tie: the sum resolves it to even, like the processor. */
function renormalize(h: number, m: number): Ext {
  const d = h + m;
  return { h: d, l: m - (d - h) };
}

// ---------- Exact integer arithmetic, for the doubtful cases ----------

/** x = m * 2^e */
function parts(x: number): [bigint, number] {
  if (x === 0) return [0n, 0];
  f64[0] = x;
  const e = (u32[1] >>> 20) & 0x7ff, m = (BigInt(u32[1] & 0xfffff) << 32n) | BigInt(u32[0]) | (e ? 1n << 52n : 0n);
  return [x < 0 ? -m : m, (e || 1) - 1075];
}
function exact(x: Ext): [bigint, number] {
  const [a, ea] = parts(x.h), [b, eb] = parts(x.l), e = b ? Math.min(ea, eb) : ea;
  return [(a << BigInt(ea - e)) + (b ? b << BigInt(eb - e) : 0n), e];
}
/** Rounds n/d * 2^e to 64 bits, ties to even. */
function fromExact(n: bigint, d: bigint, e: number): Ext {
  const neg = n < 0n !== d < 0n;
  if (n < 0n) n = -n;
  if (d < 0n) d = -d;
  if (n === 0n) return { h: 0, l: 0 };
  n <<= 200n;
  e -= 200;
  const k = (n / d).toString(2).length - 64;
  if (k > 0) { d <<= BigInt(k); e += k; }
  let m = n / d;
  const r = (n % d) * 2n;
  if (r > d || (r === d && m & 1n)) m++;
  // 64 bits = 32 high + 32 low, both exact as doubles
  const high = Number(m >> 32n) * 2 ** 32, low = Number(m & 0xffffffffn), f = neg ? -(2 ** e) : 2 ** e;
  return renormalize(high * f, low * f);
}

export const ext = (x: number): Ext => ({ h: x, l: 0 });

export function add(a: Ext, b: Ext): Ext {
  const s = a.h + b.h, bb = s - a.h, e = a.h - (s - bb) + (b.h - bb);
  const t = e + a.l, v = t + b.l, r = round(s, v, t - e === a.l && t - a.l === e && v - t === b.l && v - b.l === t);
  if (r) return r;
  const [x, ex] = exact(a), [y, ey] = exact(b), m = Math.min(ex, ey);
  return fromExact((x << BigInt(ex - m)) + (y << BigInt(ey - m)), 1n, m);
}

export const subtract = (a: Ext, b: Ext): Ext => add(a, { h: -b.h, l: -b.l });

/** Exact error of x*y rounded to double. */
function productError(x: number, y: number, p: number): number {
  let c = SPLITTER * x;
  const xh = c - (c - x), xl = x - xh;
  c = SPLITTER * y;
  const yh = c - (c - y), yl = y - yh;
  return xh * yh - p + xh * yl + xl * yh + xl * yl;
}

export function multiply(a: Ext, b: Ext): Ext {
  const p = a.h * b.h;
  const r = round(p, productError(a.h, b.h, p) + a.h * b.l + a.l * b.h, a.l === 0 && b.l === 0);
  if (r) return r;
  const [x, ex] = exact(a), [y, ey] = exact(b);
  return fromExact(x * y, 1n, ex + ey);
}

export function divide(a: Ext, b: Ext): Ext {
  const q = a.h / b.h;
  if (!Number.isFinite(q)) return ext(q);
  const p = q * b.h;
  const remainder = a.h - p - productError(q, b.h, p) + a.l - q * b.l;
  const r = round(q, remainder / b.h, false);
  if (r) return r;
  const [x, ex] = exact(a), [y, ey] = exact(b);
  return fromExact(x, y, ex - ey);
}

/** C integer conversion: truncates towards zero. */
export function toInt(a: Ext): number {
  const t = Math.trunc(a.h);
  if (t === a.h && a.l !== 0) {
    if (t > 0 && a.l < 0) return t - 1;
    if (t < 0 && a.l > 0) return t + 1;
  }
  return t + 0;
}

/** a <= n, with n an integer. */
export const atMost = (a: Ext, n: number): boolean => a.h < n || (a.h === n && a.l <= 0);
