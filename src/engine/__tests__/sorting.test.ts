import { describe, expect, it } from 'vitest';
import { getDefaultResultsSort, sortResultsContestants, toggleResultsSort } from '../sorting';
import {
  makeScoreBookKey,
  type Contestant,
  type EpisodeRecord,
  type FinaleResult,
  type ScoreBook,
} from '../types';

function makeContestant(id: string, name: string, order: number): Contestant {
  return { id, name, order };
}

function makeEp(
  episodeNumber: number,
  placements: Record<string, 'WIN' | 'HIGH' | 'SAFE' | 'LOW' | 'BTM 2' | 'ELIM'>,
): EpisodeRecord {
  return {
    episodeNumber,
    activeContestantIds: Object.keys(placements),
    placements,
    lipSyncContestantIds: [],
    eliminatedIds: Object.entries(placements)
      .filter(([, p]) => p === 'ELIM')
      .map(([id]) => id),
    manualOverrideIds: [],
    outcomeType: 'single_elim',
  };
}

describe('getDefaultResultsSort & toggleResultsSort', () => {
  it('defaults to latest episode desc during competitive episodes and finale desc after Finale', () => {
    expect(getDefaultResultsSort(4, false)).toEqual({
      column: { kind: 'episode', episodeNumber: 4 },
      direction: 'desc',
    });
    expect(getDefaultResultsSort(4, true)).toEqual({
      column: { kind: 'finale' },
      direction: 'desc',
    });
  });

  it('starts newly clicked columns in descending order and toggles active columns', () => {
    const initial = getDefaultResultsSort(3, false);

    // Click inactive PPE column -> desc
    const ppeDesc = toggleResultsSort(initial, { kind: 'ppe' });
    expect(ppeDesc).toEqual({ column: { kind: 'ppe' }, direction: 'desc' });

    // Click active PPE column -> asc
    const ppeAsc = toggleResultsSort(ppeDesc, { kind: 'ppe' });
    expect(ppeAsc).toEqual({ column: { kind: 'ppe' }, direction: 'asc' });

    // Click inactive Episode 1 -> desc
    const ep1Desc = toggleResultsSort(ppeAsc, { kind: 'episode', episodeNumber: 1 });
    expect(ep1Desc).toEqual({ column: { kind: 'episode', episodeNumber: 1 }, direction: 'desc' });

    // Click active Episode 1 -> asc
    const ep1Asc = toggleResultsSort(ep1Desc, { kind: 'episode', episodeNumber: 1 });
    expect(ep1Asc).toEqual({ column: { kind: 'episode', episodeNumber: 1 }, direction: 'asc' });

    // Finale column stays descending
    const fin = toggleResultsSort(ep1Asc, { kind: 'finale' });
    expect(fin).toEqual({ column: { kind: 'finale' }, direction: 'desc' });
    expect(toggleResultsSort(fin, { kind: 'finale' })).toEqual({
      column: { kind: 'finale' },
      direction: 'desc',
    });
  });
});

describe('sortResultsContestants — default pinned views', () => {
  const contestants = [
    makeContestant('a', 'Alpha', 0),
    makeContestant('b', 'Bravo', 1),
    makeContestant('c', 'charlie', 2),
    makeContestant('d', 'Delta', 3),
    makeContestant('e', 'Echo', 4),
    makeContestant('f', 'Foxtrot', 5),
  ];

  const episodes = [
    makeEp(1, { a: 'WIN', b: 'HIGH', c: 'SAFE', d: 'LOW', e: 'BTM 2', f: 'ELIM' }),
    makeEp(2, { a: 'SAFE', b: 'WIN', c: 'HIGH', d: 'BTM 2', e: 'ELIM' }),
    makeEp(3, { a: 'WIN', b: 'SAFE', c: 'BTM 2', d: 'ELIM' }),
  ];

  const scoreBook: ScoreBook = {
    [makeScoreBookKey('a', 1)]: { challengeScore: 36 },
    [makeScoreBookKey('b', 1)]: { challengeScore: 30 },
    [makeScoreBookKey('c', 1)]: { challengeScore: 22 },
    [makeScoreBookKey('d', 1)]: { challengeScore: 15 },
    [makeScoreBookKey('e', 1)]: { challengeScore: 10, lipSyncScore: 20 },
    [makeScoreBookKey('f', 1)]: { challengeScore: 5, lipSyncScore: 12 },

    [makeScoreBookKey('a', 2)]: { challengeScore: 22 },
    [makeScoreBookKey('b', 2)]: { challengeScore: 34 },
    [makeScoreBookKey('c', 2)]: { challengeScore: 28 },
    [makeScoreBookKey('d', 2)]: { challengeScore: 12, lipSyncScore: 18 },
    [makeScoreBookKey('e', 2)]: { challengeScore: 8, lipSyncScore: 10 },

    // Ep 3: a & b tie at score 30 -> PPE tie-breaker (a: 13/3 = 4.33 > b: 12/3 = 4.00)
    [makeScoreBookKey('a', 3)]: { challengeScore: 30 },
    [makeScoreBookKey('b', 3)]: { challengeScore: 30 },
    [makeScoreBookKey('c', 3)]: { challengeScore: 14, lipSyncScore: 24 },
    [makeScoreBookKey('d', 3)]: { challengeScore: 9, lipSyncScore: 11 },
  };

  it('pins eliminated contestants at the bottom in reverse elimination order on latest episode desc', () => {
    const sorted = sortResultsContestants({
      contestants,
      episodes,
      scoreBook,
      finale: null,
      sort: getDefaultResultsSort(3, false),
    }).map((c) => c.id);

    // Survivors: a (30, 4.33), b (30, 4.00), c (14)
    // Eliminated reverse order: d (Ep 3), e (Ep 2), f (Ep 1)
    expect(sorted).toEqual(['a', 'b', 'c', 'd', 'e', 'f']);
  });

  it('breaks ties by challengeScore desc -> PPE desc -> name A-Z within same-episode eliminations', () => {
    const eps = [makeEp(1, { a: 'WIN', b: 'WIN', c: 'ELIM', d: 'ELIM', e: 'ELIM' })];
    const sb: ScoreBook = {
      [makeScoreBookKey('a', 1)]: { challengeScore: 35 },
      [makeScoreBookKey('b', 1)]: { challengeScore: 35 },
      [makeScoreBookKey('c', 1)]: { challengeScore: 10 },
      [makeScoreBookKey('d', 1)]: { challengeScore: 12 },
      [makeScoreBookKey('e', 1)]: { challengeScore: 10 },
    };
    const cast = [
      makeContestant('b', 'Beta', 1),
      makeContestant('a', 'alpha', 0),
      makeContestant('e', 'echo', 4),
      makeContestant('c', 'Charlie', 2),
      makeContestant('d', 'Delta', 3),
    ];

    const sorted = sortResultsContestants({
      contestants: cast,
      episodes: eps,
      scoreBook: sb,
      finale: null,
      sort: getDefaultResultsSort(1, false),
    }).map((c) => c.id);

    // Survivors: a ('alpha'), b ('Beta'); Eliminated: d (12), c ('Charlie', 10), e ('echo', 10)
    expect(sorted).toEqual(['a', 'b', 'd', 'c', 'e']);
  });

  it('sorts default Finale view as WINNER -> RUNNER UP (lip sync desc / PPE desc / name A-Z) -> bronze ELIM -> earlier eliminated', () => {
    const cast = [
      makeContestant('e', 'Echo', 4),
      makeContestant('d', 'Delta', 3),
      makeContestant('c', 'Charlie', 2),
      makeContestant('b', 'Bravo', 1),
      makeContestant('a', 'Alpha', 0),
    ];
    const eps = [makeEp(1, { a: 'WIN', b: 'WIN', c: 'WIN', d: 'SAFE', e: 'ELIM' })];
    const finale: FinaleResult = {
      finalistIds: ['a', 'b', 'c', 'd'],
      placements: {
        a: 'RUNNER UP',
        b: 'WINNER',
        c: 'RUNNER UP',
        d: 'ELIM',
      },
      winnerId: 'b',
      hadFinalLipSync: true,
      finalLipSyncParticipantIds: ['a', 'b', 'c'],
      finalLipSyncScores: { a: 22, b: 31, c: 27 },
    };

    const sorted = sortResultsContestants({
      contestants: cast,
      episodes: eps,
      scoreBook: {},
      finale,
      sort: getDefaultResultsSort(1, true),
    }).map((c) => c.id);

    // b WINNER -> c RUNNER UP (27) -> a RUNNER UP (22) -> d bronze ELIM -> e Ep 1 ELIM
    expect(sorted).toEqual(['b', 'c', 'a', 'd', 'e']);
  });
});

describe('sortResultsContestants — interactive header sorts', () => {
  const contestants = [
    makeContestant('a', 'Alpha', 0),
    makeContestant('b', 'Bravo', 1),
    makeContestant('c', 'Charlie', 2),
    makeContestant('d', 'Delta', 3),
  ];

  // PPE: a = (5+5)/2 = 5.0, b = (4+3)/2 = 3.5, c = (4+3)/2 = 3.5, d = 0/1 = 0.0 (blank in Ep 2)
  const episodes = [
    makeEp(1, { a: 'WIN', b: 'HIGH', c: 'HIGH', d: 'ELIM' }),
    makeEp(2, { a: 'WIN', b: 'SAFE', c: 'SAFE' }),
  ];

  const scoreBook: ScoreBook = {
    [makeScoreBookKey('a', 1)]: { challengeScore: 30 },
    [makeScoreBookKey('b', 1)]: { challengeScore: 20 },
    [makeScoreBookKey('c', 1)]: { challengeScore: 20 },
    [makeScoreBookKey('d', 1)]: { challengeScore: 25 },
    [makeScoreBookKey('a', 2)]: { challengeScore: 35 },
    [makeScoreBookKey('b', 2)]: { challengeScore: 20 },
    [makeScoreBookKey('c', 2)]: { challengeScore: 20 },
  };

  it('does NOT pin eliminated on earlier episode sort and keeps name A-Z on ties', () => {
    const desc = sortResultsContestants({
      contestants,
      episodes,
      scoreBook,
      finale: null,
      sort: { column: { kind: 'episode', episodeNumber: 1 }, direction: 'desc' },
    }).map((c) => c.id);
    // Ep 1 desc: a(30), d(25, NOT pinned!), b(20, 'Bravo'), c(20, 'Charlie')
    expect(desc).toEqual(['a', 'd', 'b', 'c']);

    const asc = sortResultsContestants({
      contestants,
      episodes,
      scoreBook,
      finale: null,
      sort: { column: { kind: 'episode', episodeNumber: 1 }, direction: 'asc' },
    }).map((c) => c.id);
    // Ep 1 asc: b(20, 'Bravo'), c(20, 'Charlie'), d(25), a(30)
    expect(asc).toEqual(['b', 'c', 'd', 'a']);
  });

  it('always sinks blank post-elimination cells to the bottom in BOTH desc and asc episode sorts', () => {
    const desc = sortResultsContestants({
      contestants,
      episodes,
      scoreBook,
      finale: null,
      sort: { column: { kind: 'episode', episodeNumber: 2 }, direction: 'desc' },
    }).map((c) => c.id);
    expect(desc).toEqual(['a', 'b', 'c', 'd']);

    const asc = sortResultsContestants({
      contestants,
      episodes,
      scoreBook,
      finale: null,
      sort: { column: { kind: 'episode', episodeNumber: 2 }, direction: 'asc' },
    }).map((c) => c.id);
    // Blank cell 'd' stays at the bottom even in ascending sort!
    expect(asc).toEqual(['b', 'c', 'a', 'd']);
  });

  it('flips PPE tie-breaker direction on episode sorts while keeping name tie-breaker A-Z', () => {
    const cast = [
      makeContestant('lowPpe', 'Alpha', 0),
      makeContestant('highPpe', 'Zeta', 1),
      makeContestant('other', 'Mid', 2),
    ];
    const eps = [
      makeEp(1, { lowPpe: 'LOW', highPpe: 'WIN', other: 'HIGH' }),
      makeEp(2, { lowPpe: 'SAFE', highPpe: 'SAFE', other: 'SAFE' }),
    ];
    const sb: ScoreBook = {
      [makeScoreBookKey('lowPpe', 1)]: { challengeScore: 10 },
      [makeScoreBookKey('highPpe', 1)]: { challengeScore: 30 },
      [makeScoreBookKey('other', 1)]: { challengeScore: 20 },
      [makeScoreBookKey('lowPpe', 2)]: { challengeScore: 25 },
      [makeScoreBookKey('highPpe', 2)]: { challengeScore: 25 },
      [makeScoreBookKey('other', 2)]: { challengeScore: 25 },
    };

    const ep1Desc = sortResultsContestants({
      contestants: cast,
      episodes: eps,
      scoreBook: sb,
      finale: null,
      sort: { column: { kind: 'episode', episodeNumber: 2 }, direction: 'desc' },
    }).map((c) => c.id);
    expect(ep1Desc).toEqual(['highPpe', 'other', 'lowPpe']);

    const ep2Asc = sortResultsContestants({
      contestants: cast,
      episodes: eps,
      scoreBook: sb,
      finale: null,
      sort: { column: { kind: 'episode', episodeNumber: 2 }, direction: 'asc' },
    }).map((c) => c.id);
    // PPE flips to ascending: lowPpe (2.5) -> other (3.5) -> highPpe (4.0)
    expect(ep2Asc).toEqual(['lowPpe', 'other', 'highPpe']);
  });

  it('sorts by unrounded PPE in desc and asc with name always A-Z', () => {
    const desc = sortResultsContestants({
      contestants,
      episodes,
      scoreBook,
      finale: null,
      sort: { column: { kind: 'ppe' }, direction: 'desc' },
    }).map((c) => c.id);
    expect(desc).toEqual(['a', 'b', 'c', 'd']);

    const asc = sortResultsContestants({
      contestants,
      episodes,
      scoreBook,
      finale: null,
      sort: { column: { kind: 'ppe' }, direction: 'asc' },
    }).map((c) => c.id);
    expect(asc).toEqual(['d', 'b', 'c', 'a']);
  });
});
