// ESMS engine. GPL v2 or later.
//
// Match summary in 10-15 sentences, with our own texts. It uses none of the engine's randomness: the same match always gives the same summary.
import { en } from './locales/en.ts';
import type { Locale } from './locales/locale.ts';
import type { EventType, MatchEvent, MatchResult } from './match.ts';

export type SummaryLine = { minute: number | null; type: EventType | 'yellows' | 'substitutions' | 'man-of-the-match'; team: 0 | 1 | null; text: string };

const MAX_LINES = 15;
const WEIGHT: Record<string, number> = { 'one-on-one-saved': 5, 'one-on-one-missed': 4, 'one-on-one-cleared': 4, saved: 3, 'off-target': 1 };

export function summarize(r: MatchResult, locale: Locale = en): SummaryLine[] {
  const L = locale.summary, teams = r.teams.map(t => t.name), n = (s?: string) => (s ?? '').replaceAll('_', ' ');
  const list = (xs: string[]) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} ${locale.and} ${xs.at(-1)}`);
  /** Alternates the variants so that none is used twice in a row. */
  const turn: Record<string, number> = {};
  const vary = (key: string, variants: string[]) => variants[(turn[key] = (turn[key] ?? r.seed) + 1) % variants.length];

  function goal(e: MatchEvent): string {
    const t = teams[e.team], own = e.score[e.team], diff = own - e.score[1 - e.team];
    const effect = diff === 0 ? vary('equalizes', L.equalizes(t)) : diff === 1 ? (own === 1 ? vary('opens', L.opens(t)) : vary('leads', L.leads(t)))
      : diff > 1 ? vary('extends', L.extends(t)) : vary('reduces', L.reduces(t));
    const how = e.type === 'own-goal' ? L.ownGoal(n(e.player)) : e.type === 'penalty-goal' ? L.penaltyGoal(n(e.player))
      : L.scoredBy(n(e.player)) + (e.other ? vary('assisted', L.assistedBy(n(e.other))) : vary('alone', L.alone));
    return L.goal(e.score.join('-'), effect, how);
  }

  function text(e: MatchEvent): string {
    const p = n(e.player), o = n(e.other), t = teams[e.team], score = `${teams[0]} ${e.score.join('-')} ${teams[1]}`;
    switch (e.type) {
      case 'goal': case 'penalty-goal': case 'own-goal': return goal(e);
      case 'disallowed-goal': return L.disallowed(p, t);
      case 'missed-penalty': return e.detail === 'saved' ? L.penaltySaved(p, o) : L.penaltyOff(p, t);
      case 'red': return L.red(p, t, e.detail === 'second-yellow');
      case 'yellow': return L.yellow(p, t);
      case 'injury': {
        const sub = r.events.find(x => x.type === 'substitution' && x.team === e.team && x.other === e.player);
        return L.injury(p, t, sub && n(sub.player));
      }
      case 'substitution': return L.substitution(t, p, o);
      case 'tactic': return L.tactic(t, e.detail!);
      case 'chance':
        if (e.detail === 'one-on-one-saved') return vary('one-on-one', L.oneOnOneSaved(p, o));
        if (e.detail === 'one-on-one-missed') return L.oneOnOneMissed(p, t, o);
        if (e.detail === 'one-on-one-cleared') return L.oneOnOneCleared(p, o);
        if (e.detail === 'saved') return vary('saved', L.saved(p, t, o));
        return vary('off-target', L.offTarget(p, t));
      case 'half-time': return L.halfTime(score);
      case 'extra-time': return L.extraTime;
      case 'shootout': return L.shootout(t, `${r.shootout![e.team]}-${r.shootout![1 - e.team]}`);
      case 'full-time': return L.fullTime(score, r.shootout?.join('-'));
      default: return '';
    }
  }

  const of = (...types: EventType[]) => r.events.filter(e => types.includes(e.type));
  const fixed = of('goal', 'penalty-goal', 'own-goal', 'disallowed-goal', 'missed-penalty', 'red', 'injury', 'half-time', 'extra-time', 'shootout', 'full-time');
  const injured = new Set(of('injury').map(e => `${e.team}${e.player}`));
  const yellows = of('yellow'), substitutions = of('substitution').filter(e => !injured.has(`${e.team}${e.other}`));

  // Cards and substitutions go one by one if they fit; otherwise, grouped in a single sentence.
  let room = MAX_LINES - 1 - fixed.length - 3; // 1 for the man of the match and 3 for the chances
  const single: MatchEvent[] = [], grouped: SummaryLine[] = [];
  const place = (events: MatchEvent[], type: 'yellows' | 'substitutions', group: (events: MatchEvent[]) => string) => {
    if (!events.length) return;
    if (events.length <= Math.min(3, room)) { single.push(...events); room -= events.length; }
    else { grouped.push({ minute: null, type, team: null, text: group(events) }); room--; }
  };
  place(substitutions, 'substitutions', xs => L.substitutions(list(xs.map(e => L.replaces(n(e.player), n(e.other), e.minute)))));
  place(yellows, 'yellows', xs => L.yellows(list(xs.map(e => `${n(e.player)} (${e.minute}')`))));

  // The best chances: the clearest first and, if equal, those with a closer score and later in the match.
  const value = (e: MatchEvent) => WEIGHT[e.detail ?? ''] * 100 - Math.abs(e.score[0] - e.score[1]) * 40 + e.minute / 2;
  const best = of('chance').sort((a, b) => value(b) - value(a)).slice(0, Math.max(0, Math.min(4, 3 + room), 10 - 1 - fixed.length - single.length - grouped.length));

  const chosen = new Set([...fixed, ...single, ...best]);
  const lines: SummaryLine[] = r.events.filter(e => chosen.has(e)).map(e => ({
    minute: ['full-time', 'half-time', 'shootout', 'extra-time'].includes(e.type) ? null : e.minute, type: e.type,
    team: e.type === 'half-time' || e.type === 'extra-time' || e.type === 'full-time' ? null : e.team, text: text(e),
  }));
  const star = r.teams[r.manOfTheMatch.team].players.find(p => p.name === r.manOfTheMatch.name)!;
  const merits = (['goals', 'assists', 'saves', 'tackles', 'keyPasses'] as const).filter(k => star[k])
    .map(k => `${star[k]} ${L.merits[k][star[k] === 1 ? 0 : 1]}`).slice(0, 3);
  return [...lines, ...grouped, {
    minute: null, type: 'man-of-the-match', team: r.manOfTheMatch.team, text: L.manOfTheMatch(n(star.name), teams[r.manOfTheMatch.team], list(merits)),
  }];
}
