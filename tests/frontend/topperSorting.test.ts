import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  parsePositiveOverallRank,
  parseTopperMarks,
  sortOverallToppers,
} from '../../src/utils/topperSorting.ts';

describe('Overall Toppers Dense Ranking & Marks Sorting', () => {
  it('parses numeric marks across common score formats', () => {
    assert.equal(parseTopperMarks('500'), 500);
    assert.equal(parseTopperMarks('480/500'), 480);
    assert.equal(parseTopperMarks('585.5 / 600'), 585.5);
    assert.equal(parseTopperMarks(''), null);
    assert.equal(parseTopperMarks('N/A'), null);
  });

  it('validates manual positive integer rank input', () => {
    assert.equal(parsePositiveOverallRank('1'), 1);
    assert.equal(parsePositiveOverallRank('4'), 4);
    assert.equal(parsePositiveOverallRank(' 12 '), 12);
    assert.equal(parsePositiveOverallRank(''), null);
    assert.equal(parsePositiveOverallRank('0'), null);
    assert.equal(parsePositiveOverallRank('-2'), null);
    assert.equal(parsePositiveOverallRank('1.5'), null);
    assert.equal(parsePositiveOverallRank('1st'), null);
  });

  it('allows two and five students to share rank 1 sorted by marks descending', () => {
    const sslcFiveRankOnes = [
      { id: 's1', student_name: 'Student C', rank: 1, score: '495/500', display_order: 0 },
      { id: 's2', student_name: 'Student A', rank: 1, score: '500/500', display_order: 1 },
      { id: 's3', student_name: 'Student E', rank: 1, score: '490/500', display_order: 2 },
      { id: 's4', student_name: 'Student B', rank: 1, score: '500/500', display_order: 3 },
      { id: 's5', student_name: 'Student D', rank: 1, score: '492/500', display_order: 4 },
    ];

    const sorted = sortOverallToppers(sslcFiveRankOnes);
    assert.deepEqual(
      sorted.map((s) => s.rank),
      [1, 1, 1, 1, 1],
    );
    assert.deepEqual(
      sorted.map((s) => s.student_name),
      ['Student A', 'Student B', 'Student C', 'Student D', 'Student E'],
    );
  });

  it('sorts dense ranking pattern 1, 1, 1, 2, 3, 3, 4 with marks descending inside shared ranks', () => {
    const hscToppers = [
      { id: '1', student_name: 'Rank4', rank: 4, score: '560/600', display_order: 0 },
      { id: '2', student_name: 'Rank1 Low', rank: 1, score: '590/600', display_order: 1 },
      { id: '3', student_name: 'Rank3 Low', rank: 3, score: '570/600', display_order: 2 },
      { id: '4', student_name: 'Rank1 High', rank: 1, score: '598/600', display_order: 3 },
      { id: '5', student_name: 'Rank2', rank: 2, score: '582/600', display_order: 4 },
      { id: '6', student_name: 'Rank3 High', rank: 3, score: '575/600', display_order: 5 },
      { id: '7', student_name: 'Rank1 Mid', rank: 1, score: '595/600', display_order: 6 },
    ];

    const sorted = sortOverallToppers(hscToppers);
    assert.deepEqual(
      sorted.map((t) => [t.rank, t.student_name]),
      [
        [1, 'Rank1 High'],
        [1, 'Rank1 Mid'],
        [1, 'Rank1 Low'],
        [2, 'Rank2'],
        [3, 'Rank3 High'],
        [3, 'Rank3 Low'],
        [4, 'Rank4'],
      ],
    );
    // Input array must not be mutated
    assert.equal(hscToppers[0].student_name, 'Rank4');
  });

  it('re-sorts cleanly after editing a student rank to an already-used rank', () => {
    const records = [
      { id: 'a', student_name: 'Student A', rank: 1, score: '500', display_order: 0 },
      { id: 'b', student_name: 'Student B', rank: 2, score: '490', display_order: 1 },
      { id: 'c', student_name: 'Student C', rank: 1, score: '498', display_order: 2 },
    ];

    const edited = records.map((r) => (r.id === 'b' ? { ...r, rank: 1, score: '499' } : r));
    const sorted = sortOverallToppers(edited);
    assert.deepEqual(
      sorted.map((r) => [r.rank, r.student_name, r.score]),
      [
        [1, 'Student A', '500'],
        [1, 'Student B', '499'],
        [1, 'Student C', '498'],
      ],
    );
  });
});
