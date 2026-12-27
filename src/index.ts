// ESMS engine. GPL v2 or later.
//
// Library entry point: what an application can use.
import { join } from 'node:path';

export {
  dribblingOf, extend, num, parseConfig, parseLineup, parseRoster, parseTactics, setPiecesOf, validateLineup, writeLineup, writeOrder, writeRoster,
  type Condition, type Config, type Instruction, type Lineup, type Multipliers, type Order, type PlayerRecord, type Side,
} from './data.ts';
export { en } from './locales/en.ts';
export { es } from './locales/es.ts';
export type { Locale } from './locales/locale.ts';
export { playMatch, type EventType, type MatchEvent, type MatchInput, type MatchResult, type PlayerStats, type TeamInput, type TeamResult } from './match.ts';
export { parsePhrases, type Phrases } from './phrases.ts';
export { Random } from './random.ts';
export { replaceUnavailable } from './replacements.ts';
export { summarize, type SummaryLine } from './summary.ts';
export { trainRoster, updateRoster, type PlayerChange, type Training } from './updater.ts';

/** Folder with league.dat, tactics.dat, the phrases (phrases.en.dat and phrases.es.dat, in UTF-8) and two sample teams in teams/. */
export const DATA_DIR = join(import.meta.dirname, '../data');
