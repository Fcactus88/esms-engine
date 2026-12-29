// ESMS engine. GPL v2 or later.
//
// Library entry point: what an application can use. It needs no disk; the folder with the data files is in data-dir.ts.
export {
  dribblingOf, extend, headingOf, LEVELS, modeOf, num, parseConfig, parseLineup, parsePosition, parseRoster, parseTactics, roleOf, ROLES, scaleRoster, setPiecesOf, validateLineup, withMode, writeLineup, writeOrder,
  writePosition, writeRoster,
  type Condition, type Config, type Instruction, type LevelName, type Lineup, type Mode, type Multipliers, type Order, type PlayerRecord, type Role, type Side,
} from './data.ts';
export { en } from './locales/en.ts';
export { es } from './locales/es.ts';
export type { Locale } from './locales/locale.ts';
export { validateHalfTime, type HalfTime, type HalfTimeChanges, type HalfTimePlayer, type HalfTimeTeam } from './halftime.ts';
export { playFirstHalf, playMatch, type EventType, type MatchEvent, type MatchInput, type MatchResult, type PlayerStats, type Referee, type TeamInput, type TeamResult } from './match.ts';
export { parsePhrases, type Phrases } from './phrases.ts';
export { Random } from './random.ts';
export { replaceUnavailable } from './replacements.ts';
export { summarize, type SummaryLine } from './summary.ts';
export { trainRoster, updateRoster, type PlayerChange, type Training } from './updater.ts';
