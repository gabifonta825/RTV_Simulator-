import { assertValidScore } from './scoring';
import { compareNamesAsc, type LipSyncOutcomeType } from './types';

/** Input data for a single lip-sync participant. */
export interface LipSyncParticipant {
  id: string;
  name: string;
  order: number;
  lipSyncScore: number;
  prePpe: number | null;
}

/** Input bundle for unified lip sync resolution. */
export interface LipSyncInput {
  participants: readonly LipSyncParticipant[];
  episodeNumber: number;
  activeCount: number;
}

/** Resolved lip sync outcome containing placements for all participants. */
export interface LipSyncResolution {
  outcomeType: LipSyncOutcomeType;
  placements: Record<string, 'BTM 2' | 'ELIM'>;
  stayedIds: string[];
  eliminatedIds: string[];
}

function isSashayEligible(participant: LipSyncParticipant, episodeNumber: number): boolean {
  if (participant.lipSyncScore >= 7) return false;
  return episodeNumber === 1 || (participant.prePpe !== null && participant.prePpe < 3);
}

function isShantayEligible(participant: LipSyncParticipant, episodeNumber: number): boolean {
  if (participant.lipSyncScore <= 30) return false;
  return episodeNumber === 1 || (participant.prePpe !== null && participant.prePpe >= 3);
}

function compareSashayCapPriority(a: LipSyncParticipant, b: LipSyncParticipant): number {
  if (a.lipSyncScore !== b.lipSyncScore) {
    return a.lipSyncScore - b.lipSyncScore;
  }
  const ppeA = a.prePpe ?? Number.NEGATIVE_INFINITY;
  const ppeB = b.prePpe ?? Number.NEGATIVE_INFINITY;
  if (ppeA !== ppeB) {
    return ppeA - ppeB;
  }
  return compareNamesAsc(a.name, b.name);
}

function buildResolution(
  orderedParticipants: readonly LipSyncParticipant[],
  eliminatedIdSet: ReadonlySet<string>,
  outcomeType: LipSyncOutcomeType,
): LipSyncResolution {
  const placements: Record<string, 'BTM 2' | 'ELIM'> = {};
  const stayedIds: string[] = [];
  const eliminatedIds: string[] = [];

  for (const participant of orderedParticipants) {
    if (eliminatedIdSet.has(participant.id)) {
      placements[participant.id] = 'ELIM';
      eliminatedIds.push(participant.id);
    } else {
      placements[participant.id] = 'BTM 2';
      stayedIds.push(participant.id);
    }
  }

  return { outcomeType, placements, stayedIds, eliminatedIds };
}

/**
 * Resolve any 2-way or multi-way (`M >= 2`) competitive lip sync using the unified rules
 * in `SPEC.md` Section 3.5, including Episode 1 PPE-gate bypass and the min-2-finalists guard.
 */
export function resolveLipSync(input: LipSyncInput): LipSyncResolution {
  const { participants, episodeNumber, activeCount } = input;
  if (participants.length < 2) {
    throw new RangeError(
      `Lip sync requires at least 2 participants (received ${participants.length}).`,
    );
  }

  for (const participant of participants) {
    assertValidScore(participant.lipSyncScore);
  }

  const ordered = [...participants].sort((a, b) => a.order - b.order);

  // 1. Double / multi sashay (capped so at least 2 active contestants always remain).
  const sashayers = ordered.filter((p) => isSashayEligible(p, episodeNumber));
  if (sashayers.length >= 2) {
    const maxElims = Math.max(0, activeCount - 2);
    const chosen =
      sashayers.length > maxElims
        ? [...sashayers].sort(compareSashayCapPriority).slice(0, maxElims)
        : sashayers;
    return buildResolution(
      ordered,
      new Set(chosen.map((p) => p.id)),
      chosen.length >= 2 ? 'multi_sashay' : chosen.length === 1 ? 'single_elim' : 'draw',
    );
  }

  const minScore = Math.min(...ordered.map((p) => p.lipSyncScore));
  const lowestGroup = ordered.filter((p) => p.lipSyncScore === minScore);

  // 2. Double / multi shantay (only when every lowest scorer qualifies).
  const shantayers = ordered.filter((p) => isShantayEligible(p, episodeNumber));
  const shantayIds = new Set(shantayers.map((p) => p.id));
  if (shantayers.length >= 2 && lowestGroup.every((p) => shantayIds.has(p.id))) {
    return buildResolution(ordered, new Set(), 'multi_shantay');
  }

  // 3. Standard elimination or equal-score tie resolution.
  if (lowestGroup.length === 1) {
    return buildResolution(
      ordered,
      new Set([(lowestGroup[0] as LipSyncParticipant).id]),
      'single_elim',
    );
  }

  if (episodeNumber === 1 || lowestGroup.every((p) => p.prePpe === null)) {
    return buildResolution(ordered, new Set(), 'draw');
  }

  const minPpe = Math.min(...lowestGroup.map((p) => p.prePpe as number));
  const lowestPpeGroup = lowestGroup.filter((p) => p.prePpe === minPpe);
  if (lowestPpeGroup.length === 1) {
    return buildResolution(
      ordered,
      new Set([(lowestPpeGroup[0] as LipSyncParticipant).id]),
      'single_elim',
    );
  }

  return buildResolution(ordered, new Set(), 'draw');
}
