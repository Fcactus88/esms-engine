// ESMS engine. Port of ESMS+ (based on ESMS, (C) 1998-2005 Eli Bendersky). GPL v2 or later.
//
// Generator of the Windows C library, the one ESMS.exe 3.40 uses.

export class Random {
  #s: number;

  constructor(seed: number) {
    this.#s = seed >>> 0;
  }

  #rand(): number {
    this.#s = (Math.imul(this.#s, 214013) + 2531011) >>> 0;
    return (this.#s >>> 16) & 0x7fff;
  }

  /** Integer from 0 to n-1. Draws again if it falls in the tail that would skew the distribution. */
  random(n: number): number {
    if (n < 1) return 0; // the original would divide by zero
    const cap = Math.trunc(0x7fff / n) * n;
    if (cap === 0) return this.#rand() % n;
    let r: number;
    do r = this.#rand(); while (r > cap);
    return r % n;
  }

  /** True with probability p/10000. */
  randomp(p: number): boolean {
    return this.random(10000) < p;
  }
}
