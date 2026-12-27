// ESMS engine. GPL v2 or later.
//
// Texts shown to the player. The full commentary is not here: it comes from data/phrases.*.dat.
type Text = (...args: string[]) => string;
/** Interchangeable sentences; the summary alternates them. */
type Variants = (...args: string[]) => string[];
type OneMany = [one: string, many: string];

export type Locale = {
  and: string;
  /** Problems found by validateLineup. */
  lineup: {
    unknownTactic: Text; squadSize: (substitutes: number) => string; firstNotKeeper: string; unknownPosition: Text; repeated: Text; notInRoster: Text;
    injured: (player: string, matches: number) => string; suspended: (player: string, matches: number) => string; oneKeeper: string;
    range: (what: string, count: number, min: number, max: number) => string; lines: Record<'DF' | 'MF' | 'DM' | 'AM' | 'FW', string>;
    unknownSide: Text; instruction: Text; setPieceTaker: Text; marking: Text;
    penaltyTaker: Text; aggression: string; inOrder: Text; tooManyOrders: Text; playerOut: string; playerIn: string; position: string; tactic: string;
    player: string; noCondition: string; repeatedCondition: string; conditionPosition: string; condition: string;
  };
  /** Problems found by validateHalfTime. */
  halfTime: { tooMany: (left: number) => string; notPlaying: Text; notOnBench: Text; oneKeeper: string };
  summary: {
    goal: Text; equalizes: Variants; opens: Variants; leads: Variants; extends: Variants; reduces: Variants;
    ownGoal: Text; penaltyGoal: Text; scoredBy: Text; assistedBy: Variants; alone: string[]; disallowed: Text; penaltySaved: Text; penaltyOff: Text;
    red: (player: string, team: string, secondYellow: boolean) => string; yellow: Text; injury: (player: string, team: string, replacedBy?: string) => string;
    substitution: Text; tactic: Text; oneOnOneSaved: Variants; oneOnOneMissed: Text; oneOnOneCleared: Text; saved: Variants; offTarget: Variants;
    halfTime: Text; extraTime: string; shootout: Text; fullTime: (score: string, penalties?: string) => string;
    substitutions: Text; replaces: (playerIn: string, playerOut: string, minute: number) => string; yellows: Text;
    manOfTheMatch: (player: string, team: string, merits?: string) => string;
    merits: Record<'goals' | 'assists' | 'saves' | 'tackles' | 'keyPasses', OneMany>;
  };
};
