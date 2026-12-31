import { describe, expect, it } from 'vitest';
import {
  TOP4_PROMPT_COPY,
  buildCritiquesSummary,
  buildFinaleNarrative,
  buildLipSyncNarrative,
  buildLipSyncTierLines,
  buildPerformanceSummaryGroups,
  buildSafeAnnouncement,
  formatEpisodeCellText,
  formatFinaleCellText,
  formatNameList,
} from '../copy';
import { makeScoreBookKey, type Contestant, type EpisodeRecord, type FinaleResult } from '../types';

function makeContestant(id: string, name: string, order: number): Contestant {
  return { id, name, order };
}

describe('formatNameList', () => {
  it('formats 0, 1, 2, 3, and 4 names with no Oxford comma', () => {
    expect(formatNameList([])).toBe('');
    expect(formatNameList(['A'])).toBe('A');
    expect(formatNameList(['A', 'B'])).toBe('A and B');
    expect(formatNameList(['A', 'B', 'C'])).toBe('A, B and C');
    expect(formatNameList(['W', 'H', 'K', 'J'])).toBe('W, H, K and J');
  });
});

describe('buildPerformanceSummaryGroups', () => {
  it('groups non-empty tiers best-to-worst, preserves cast order (non-spoiler), fixes typos, and omits numeric scores', () => {
    const cast = [
      makeContestant('x', 'X', 0),
      makeContestant('y', 'Y', 1),
      makeContestant('z', 'Z', 2),
      makeContestant('w', 'W', 3),
      makeContestant('h', 'H', 4),
    ];
    const episode: EpisodeRecord = {
      episodeNumber: 1,
      activeContestantIds: ['x', 'y', 'z', 'w', 'h'],
      placements: { x: 'HIGH', y: 'WIN', z: 'HIGH', w: 'SAFE', h: 'BTM 2' },
      lipSyncContestantIds: ['h'],
      eliminatedIds: [],
      manualOverrideIds: [],
      outcomeType: 'draw',
    };
    const scoreBook = {
      [makeScoreBookKey('x', 1)]: { challengeScore: 31 },
      [makeScoreBookKey('y', 1)]: { challengeScore: 36 }, // highest score, still cast order: X, Y and Z
      [makeScoreBookKey('z', 1)]: { challengeScore: 33 },
      [makeScoreBookKey('w', 1)]: { challengeScore: 22 },
      [makeScoreBookKey('h', 1)]: { challengeScore: 15 },
    };

    const groups = buildPerformanceSummaryGroups(cast, episode, scoreBook);
    expect(groups).toEqual([
      {
        tier: 'amazing',
        contestantIds: ['x', 'y', 'z'],
        caption: 'X, Y and Z did amazing',
      },
      {
        tier: 'slightly above average',
        contestantIds: ['w'],
        caption: 'W did slightly above average',
      },
      {
        tier: 'average',
        contestantIds: ['h'],
        caption: 'H did average',
      },
    ]);
  });
});

describe('buildSafeAnnouncement & buildCritiquesSummary', () => {
  const cast = [
    makeContestant('a', 'A', 0),
    makeContestant('b', 'B', 1),
    makeContestant('c', 'C', 2),
    makeContestant('d', 'D', 3),
    makeContestant('e', 'E', 4),
    makeContestant('f', 'F', 5),
  ];

  it('builds cast-order SAFE announcement or returns null when zero contestants are SAFE', () => {
    const withSafe: EpisodeRecord = {
      episodeNumber: 1,
      activeContestantIds: ['a', 'b', 'c', 'd', 'e', 'f'],
      placements: { a: 'WIN', b: 'SAFE', c: 'HIGH', d: 'SAFE', e: 'BTM 2', f: 'ELIM' },
      lipSyncContestantIds: ['e', 'f'],
      eliminatedIds: ['f'],
      manualOverrideIds: [],
      outcomeType: 'single_elim',
    };
    expect(buildSafeAnnouncement(cast, withSafe)).toEqual({
      contestantIds: ['b', 'd'],
      caption: 'B and D, you are safe!',
    });

    const withoutSafe: EpisodeRecord = {
      episodeNumber: 3,
      activeContestantIds: ['a', 'b', 'c', 'd'],
      placements: { a: 'WIN', b: 'HIGH', c: 'BTM 2', d: 'ELIM' },
      lipSyncContestantIds: ['c', 'd'],
      eliminatedIds: ['d'],
      manualOverrideIds: [],
      outcomeType: 'single_elim',
    };
    expect(buildSafeAnnouncement(cast, withoutSafe)).toBeNull();
  });

  it('builds critiques for single WIN, multi WIN, 2-way bottom, 3+-way bottom, and graceful null when empty', () => {
    const standard: EpisodeRecord = {
      episodeNumber: 1,
      activeContestantIds: ['a', 'b', 'c', 'd', 'e', 'f'],
      placements: { a: 'WIN', b: 'HIGH', c: 'SAFE', d: 'LOW', e: 'BTM 2', f: 'ELIM' },
      lipSyncContestantIds: ['e', 'f'],
      eliminatedIds: ['f'],
      manualOverrideIds: [],
      outcomeType: 'single_elim',
    };
    expect(buildCritiquesSummary(cast, standard)).toEqual({
      positive: { contestantIds: ['a', 'b'], caption: 'A and B got positive critiques' },
      negative: { contestantIds: ['d', 'e', 'f'], caption: 'D, E and F got negative critiques' },
      winners: {
        contestantIds: ['a'],
        caption: "A, congratulations, you are the winner of this week's challenge",
      },
      bottom: {
        contestantIds: ['e', 'f'],
        caption: "E and F, I'm sorry my dears but you are both up for elimination",
      },
    });

    const multiWinThreeBottom: EpisodeRecord = {
      episodeNumber: 2,
      activeContestantIds: ['a', 'b', 'c', 'd', 'e'],
      placements: { a: 'WIN', b: 'WIN', c: 'BTM 2', d: 'BTM 2', e: 'ELIM' },
      lipSyncContestantIds: ['c', 'd', 'e'],
      eliminatedIds: ['e'],
      manualOverrideIds: [],
      outcomeType: 'single_elim',
    };
    expect(buildCritiquesSummary(cast, multiWinThreeBottom)).toEqual({
      positive: { contestantIds: ['a', 'b'], caption: 'A and B got positive critiques' },
      negative: { contestantIds: ['c', 'd', 'e'], caption: 'C, D and E got negative critiques' },
      winners: {
        contestantIds: ['a', 'b'],
        caption: "A and B, congratulations, you are the winners of this week's challenge",
      },
      bottom: {
        contestantIds: ['c', 'd', 'e'],
        caption: "C, D and E, I'm sorry my dears, you are all up for elimination",
      },
    });

    // All-tied case: 0 positive critiques, 0 winners
    const allTied: EpisodeRecord = {
      episodeNumber: 1,
      activeContestantIds: ['a', 'b', 'c', 'd'],
      placements: { a: 'BTM 2', b: 'BTM 2', c: 'BTM 2', d: 'BTM 2' },
      lipSyncContestantIds: ['a', 'b', 'c', 'd'],
      eliminatedIds: [],
      manualOverrideIds: [],
      outcomeType: 'draw',
    };
    const summary = buildCritiquesSummary(cast, allTied);
    expect(summary.positive).toBeNull();
    expect(summary.winners).toBeNull();
    expect(summary.negative?.caption).toBe('A, B, C and D got negative critiques');
  });
});

describe('buildLipSyncTierLines & buildLipSyncNarrative', () => {
  const cast = [
    makeContestant('a', 'A', 0),
    makeContestant('b', 'B', 1),
    makeContestant('c', 'C', 2),
    makeContestant('d', 'D', 3),
  ];

  it('groups identical tiers with both did / all did and splits different tiers highest-to-lowest', () => {
    expect(buildLipSyncTierLines(cast, ['a', 'b'], { a: 32, b: 35 })).toEqual([
      'A and B both did amazing',
    ]);

    expect(buildLipSyncTierLines(cast, ['a', 'b', 'c'], { a: 4, b: 2, c: 6 })).toEqual([
      'A, B and C all did very bad',
    ]);

    expect(
      buildLipSyncTierLines(cast, ['a', 'b', 'c', 'd'], { a: 14, b: 34, c: 28, d: 26 }),
    ).toEqual(['B did amazing', 'C and D both did good', 'A did average']);
  });

  it('formats standard, double shantay, double sashay, and 3-way lip sync narratives with no numeric scores', () => {
    const standard = buildLipSyncNarrative(
      cast,
      {
        episodeNumber: 2,
        activeContestantIds: ['a', 'b', 'c', 'd'],
        placements: { a: 'WIN', b: 'HIGH', c: 'BTM 2', d: 'ELIM' },
        lipSyncContestantIds: ['c', 'd'],
        eliminatedIds: ['d'],
        manualOverrideIds: [],
        outcomeType: 'single_elim',
      },
      {
        [makeScoreBookKey('c', 2)]: { challengeScore: 10, lipSyncScore: 28 },
        [makeScoreBookKey('d', 2)]: { challengeScore: 8, lipSyncScore: 14 },
      },
    );
    expect(standard).toEqual({
      callout: 'C and D, the time has come for you to lipsync FOR YOUR... LIFE!!!',
      tierLines: ['C did good', 'D did average'],
      shantay: { contestantIds: ['c'], caption: 'C, shantay, you stay!' },
      sashay: { contestantIds: ['d'], caption: 'D, sashay, away!' },
    });

    const doubleShantay = buildLipSyncNarrative(
      cast,
      {
        episodeNumber: 2,
        activeContestantIds: ['a', 'b', 'c', 'd'],
        placements: { a: 'WIN', b: 'HIGH', c: 'BTM 2', d: 'BTM 2' },
        lipSyncContestantIds: ['c', 'd'],
        eliminatedIds: [],
        manualOverrideIds: [],
        outcomeType: 'multi_shantay',
      },
      {
        [makeScoreBookKey('c', 2)]: { challengeScore: 10, lipSyncScore: 33 },
        [makeScoreBookKey('d', 2)]: { challengeScore: 8, lipSyncScore: 35 },
      },
    );
    expect(doubleShantay.shantay?.caption).toBe('C and D, shantay, you both stay!');
    expect(doubleShantay.sashay).toBeNull();

    const tripleShantay = buildLipSyncNarrative(
      cast,
      {
        episodeNumber: 2,
        activeContestantIds: ['a', 'b', 'c', 'd'],
        placements: { a: 'WIN', b: 'BTM 2', c: 'BTM 2', d: 'BTM 2' },
        lipSyncContestantIds: ['b', 'c', 'd'],
        eliminatedIds: [],
        manualOverrideIds: [],
        outcomeType: 'multi_shantay',
      },
      {
        [makeScoreBookKey('b', 2)]: { challengeScore: 10, lipSyncScore: 31 },
        [makeScoreBookKey('c', 2)]: { challengeScore: 10, lipSyncScore: 32 },
        [makeScoreBookKey('d', 2)]: { challengeScore: 10, lipSyncScore: 36 },
      },
    );
    expect(tripleShantay.shantay?.caption).toBe('B, C and D, shantay, you all stay!');
    expect(tripleShantay.sashay).toBeNull();

    const doubleSashay = buildLipSyncNarrative(
      cast,
      {
        episodeNumber: 2,
        activeContestantIds: ['a', 'b', 'c', 'd'],
        placements: { a: 'WIN', b: 'HIGH', c: 'ELIM', d: 'ELIM' },
        lipSyncContestantIds: ['c', 'd'],
        eliminatedIds: ['c', 'd'],
        manualOverrideIds: [],
        outcomeType: 'multi_sashay',
      },
      {
        [makeScoreBookKey('c', 2)]: { challengeScore: 10, lipSyncScore: 3 },
        [makeScoreBookKey('d', 2)]: { challengeScore: 8, lipSyncScore: 5 },
      },
    );
    expect(doubleSashay.shantay).toBeNull();
    expect(doubleSashay.sashay?.caption).toBe(
      "C and D, I'm sorry my dears, you must both sashay away!",
    );

    const tripleSashay = buildLipSyncNarrative(
      cast,
      {
        episodeNumber: 2,
        activeContestantIds: ['a', 'b', 'c', 'd'],
        placements: { a: 'WIN', b: 'ELIM', c: 'ELIM', d: 'ELIM' },
        lipSyncContestantIds: ['b', 'c', 'd'],
        eliminatedIds: ['b', 'c', 'd'],
        manualOverrideIds: [],
        outcomeType: 'multi_sashay',
      },
      {
        [makeScoreBookKey('b', 2)]: { challengeScore: 10, lipSyncScore: 2 },
        [makeScoreBookKey('c', 2)]: { challengeScore: 10, lipSyncScore: 4 },
        [makeScoreBookKey('d', 2)]: { challengeScore: 10, lipSyncScore: 5 },
      },
    );
    expect(tripleSashay.shantay).toBeNull();
    expect(tripleSashay.sashay?.caption).toBe(
      "B, C and D, I'm sorry my dears, you must all sashay away!",
    );
  });
});

describe('Top 4, Finale narrative & cell formatters', () => {
  it('exposes exact Top 4 prompt copy', () => {
    expect(TOP4_PROMPT_COPY).toEqual({
      prompt: '4 contestants remain! How would you like to conclude the season?',
      top3Option: 'One More Episode (Top 3)',
      top4Option: 'Finish Now (Top 4)',
    });
  });

  it('builds Finale narrative with and without Final Lip Sync', () => {
    const cast = [
      makeContestant('a', 'Alpha', 0),
      makeContestant('b', 'Bravo', 1),
      makeContestant('c', 'Charlie', 2),
    ];

    const noTieFinale: FinaleResult = {
      finalistIds: ['a', 'b', 'c'],
      placements: { a: 'WINNER', b: 'RUNNER UP', c: 'RUNNER UP' },
      winnerId: 'a',
      hadFinalLipSync: false,
      finalLipSyncParticipantIds: [],
      finalLipSyncScores: {},
    };
    expect(buildFinaleNarrative(cast, noTieFinale)).toEqual({
      header: "It's time for our Grand Finale!",
      finalistsLine: 'Finalists: Alpha, Bravo and Charlie',
      finalLipSync: null,
      crowningLine: 'Alpha, congratulations, you are the winner of this season!',
    });

    const tieFinale: FinaleResult = {
      finalistIds: ['a', 'b', 'c'],
      placements: { a: 'WINNER', b: 'RUNNER UP', c: 'ELIM' },
      winnerId: 'a',
      hadFinalLipSync: true,
      finalLipSyncParticipantIds: ['a', 'b'],
      finalLipSyncScores: { a: 33, b: 27 },
    };
    expect(buildFinaleNarrative(cast, tieFinale)).toEqual({
      header: "It's time for our Grand Finale!",
      finalistsLine: 'Finalists: Alpha, Bravo and Charlie',
      finalLipSync: {
        callout:
          'Alpha and Bravo, you are tied at the top! The time has come for you to lipsync FOR THE CROWN!!!',
        tierLines: ['Alpha did amazing', 'Bravo did good'],
      },
      crowningLine: 'Alpha, congratulations, you are the winner of this season!',
    });
  });

  it('formats competitive episode and Finale cells accurately (including ADR-015 manual BTM 2/ELIM without lipSyncScore)', () => {
    expect(formatEpisodeCellText('WIN', { challengeScore: 36 })).toBe('WIN (36)');
    expect(formatEpisodeCellText('SAFE', { challengeScore: 22 })).toBe('SAFE (22)');
    expect(formatEpisodeCellText('BTM 2', { challengeScore: 12, lipSyncScore: 28 })).toBe(
      'BTM 2 (12 / 28)',
    );
    expect(formatEpisodeCellText('ELIM', { challengeScore: 10, lipSyncScore: 15 })).toBe(
      'ELIM (10 / 15)',
    );
    // ADR-015: manual override to BTM 2 / ELIM without recorded lipSyncScore
    expect(formatEpisodeCellText('BTM 2', { challengeScore: 12 })).toBe('BTM 2 (12)');
    expect(formatEpisodeCellText('ELIM', { challengeScore: 10 })).toBe('ELIM (10)');
    // Non-lip-sync placement with preserved lipSyncScore hides lipSyncScore
    expect(formatEpisodeCellText('SAFE', { challengeScore: 12, lipSyncScore: 28 })).toBe(
      'SAFE (12)',
    );

    expect(formatFinaleCellText('WINNER', false)).toBe('WINNER');
    expect(formatFinaleCellText('RUNNER UP', false)).toBe('RUNNER UP');
    expect(formatFinaleCellText('WINNER', true, 31)).toBe('WINNER (31)');
    expect(formatFinaleCellText('RUNNER UP', true, 24)).toBe('RUNNER UP (24)');
    expect(formatFinaleCellText('ELIM', true)).toBe('ELIM');
  });

  it('hides numeric scores while preserving placement labels when showScores is false', () => {
    expect(formatEpisodeCellText('WIN', { challengeScore: 36 }, false)).toBe('WIN');
    expect(formatEpisodeCellText('HIGH', { challengeScore: 32 }, false)).toBe('HIGH');
    expect(formatEpisodeCellText('SAFE', { challengeScore: 22 }, false)).toBe('SAFE');
    expect(formatEpisodeCellText('LOW', { challengeScore: 14 }, false)).toBe('LOW');
    expect(formatEpisodeCellText('BTM 2', { challengeScore: 12, lipSyncScore: 28 }, false)).toBe(
      'BTM 2',
    );
    expect(formatEpisodeCellText('ELIM', { challengeScore: 10, lipSyncScore: 15 }, false)).toBe(
      'ELIM',
    );

    expect(formatFinaleCellText('WINNER', true, 31, false)).toBe('WINNER');
    expect(formatFinaleCellText('RUNNER UP', true, 24, false)).toBe('RUNNER UP');
    expect(formatFinaleCellText('ELIM', true, undefined, false)).toBe('ELIM');
  });
});
