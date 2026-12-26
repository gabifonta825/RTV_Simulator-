import type { Contestant, ManualEditErrorReason } from '../../engine';

/** Human-readable English messages for typed manual-edit validation errors. */
export const MANUAL_EDIT_ERROR_MESSAGES: Readonly<Record<ManualEditErrorReason, string>> = {
  min_two_survivors_required: 'At least 2 contestants must remain active after an episode.',
  episode_not_found: 'That episode could not be found.',
  contestant_not_active: 'Only active contestants in that episode can be edited.',
};

/** Resolve contestant objects matching `ids`, preserving the exact input order. */
export function resolveContestantsByIds(
  contestants: readonly Contestant[],
  ids: readonly string[],
): Contestant[] {
  const byId = new Map(contestants.map((contestant) => [contestant.id, contestant]));
  const ordered: Contestant[] = [];
  for (const id of ids) {
    const contestant = byId.get(id);
    if (contestant) {
      ordered.push(contestant);
    }
  }
  return ordered;
}
