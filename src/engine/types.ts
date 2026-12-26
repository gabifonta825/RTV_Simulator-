/** Placement awarded to a contestant in a competitive episode. */
export type Placement = 'WIN' | 'HIGH' | 'SAFE' | 'LOW' | 'BTM 2' | 'ELIM';

/** Competitive placement excluding elimination. */
export type NonElimPlacement = Exclude<Placement, 'ELIM'>;

/** Placement awarded in the Season Finale column. */
export type FinalePlacement = 'WINNER' | 'RUNNER UP' | 'ELIM';

/** Narrative performance tier derived from a 1-36 score. */
export type PerformanceTier =
  'amazing' | 'good' | 'slightly above average' | 'average' | 'below average' | 'very bad';

/** Permanent decision made when entering an episode with 4 active contestants. */
export type Top4Decision = 'top3' | 'top4';

/** Classification of how a competitive lip sync resolved. */
export type LipSyncOutcomeType = 'single_elim' | 'multi_sashay' | 'multi_shantay' | 'draw';

/** Top-level screen identifier stored in season state and save files. */
export type Screen =
  | 'start'
  | 'settings'
  | 'performance'
  | 'safe'
  | 'critiques'
  | 'lipsync'
  | 'results'
  | 'finale_finalists'
  | 'finale_lipsync'
  | 'finale_crowning'
  | 'finale_results';

/** Immutable contestant definition created during Settings setup. */
export interface Contestant {
  id: string;
  order: number;
  name: string;
  photoDataUrl?: string;
}

/** Persistent scores recorded for a single (contestantId, episodeNumber) pair. */
export interface ScoreBookEntry {
  challengeScore?: number;
  lipSyncScore?: number;
}

/** Map of persistent scores keyed by `makeScoreBookKey(contestantId, episodeNumber)`. */
export type ScoreBook = Record<string, ScoreBookEntry>;

/** Complete record for a simulated competitive episode. */
export interface EpisodeRecord {
  episodeNumber: number;
  activeContestantIds: string[];
  placements: Record<string, Placement>;
  lipSyncContestantIds: string[];
  eliminatedIds: string[];
  manualOverrideIds: string[];
  outcomeType: LipSyncOutcomeType;
}

/** Final results produced by the Season Finale without modifying PPE. */
export interface FinaleResult {
  finalistIds: string[];
  placements: Record<string, FinalePlacement>;
  winnerId: string;
  hadFinalLipSync: boolean;
  finalLipSyncParticipantIds: string[];
  finalLipSyncScores: Record<string, number>;
}

/** Serialized/in-memory season snapshot matching `SPEC.md` save schema v1. */
export interface SeasonState {
  screen: Screen;
  currentEpisode: number;
  contestants: Contestant[];
  scoreBook: ScoreBook;
  episodes: EpisodeRecord[];
  top4Decision: Top4Decision | null;
  finale: FinaleResult | null;
}

/** Build the canonical `ScoreBook` lookup key for a contestant and episode. */
export function makeScoreBookKey(contestantId: string, episodeNumber: number): string {
  return `${contestantId}:${episodeNumber}`;
}

/** Compare two contestant names alphabetically (A-Z, case-insensitive). */
export function compareNamesAsc(a: string, b: string): number {
  const left = a.toLowerCase();
  const right = b.toLowerCase();
  if (left < right) return -1;
  if (left > right) return 1;
  return 0;
}
