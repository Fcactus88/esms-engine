// ESMS engine. Port of ESMS+ (based on ESMS, (C) 1998-2005 Eli Bendersky). GPL v2 or later.
import type { Random } from './random.ts';

export type Phrases = Map<string, string[]>;

/** Parses a phrase file (language.dat in the original). Like the original, it skips lines that lack a bracket or brace. */
export function parsePhrases(text: string): Phrases {
  const m: Phrases = new Map();
  for (const l of text.split(/\r?\n/)) {
    const a = l.indexOf('['), b = l.indexOf(']'), c = l.indexOf('{'), d = l.indexOf('}');
    if (a < 0 || b < 0 || c < 0 || d < 0) continue;
    const ev = l.slice(a + 1, b);
    const phrase = l.slice(c + 1, d < c ? undefined : d);
    const list = m.get(ev);
    if (list) list.push(phrase);
    else m.set(ev, [phrase]);
  }
  return m;
}

type Ready = { text: string; odd: boolean };
/** Each phrase is prepared once. */
const prepared = new Map<string, Ready>();
function prepare(f: string): Ready {
  let r = prepared.get(f);
  if (!r) prepared.set(f, r = { text: f.replaceAll('%%s', '%s').replaceAll('\\n', '\n'), odd: f.split('%').length > 6 });
  return r;
}

/** printf reduced to what the phrases use: %s and %d, with optional width. */
function format(f: string, args: (string | number)[]): string {
  let i = 0;
  return f.replace(/%(-?)(\d*)[sd]/g, (_, left, width) => {
    const v = String(args[i++] ?? '');
    return left ? v.padEnd(Number(width)) : v.padStart(Number(width));
  });
}

/**
 * Picks a phrase and fills it in. Only uses randomness if there is more than one.
 * With more than 5 % signs the original crashed (a 3.40 phrase has "%%s" by mistake); here it warns and goes on.
 */
export function phrase(fr: Phrases, rng: Random, event: string, args: (string | number)[], warn?: () => void): string {
  const options = fr.get(event);
  if (!options) throw new Error(`No phrases for ${event}`);
  const f = prepare(options[options.length > 1 ? rng.random(options.length) : 0]);
  if (f.odd) warn?.();
  return format(f.text, args);
}
