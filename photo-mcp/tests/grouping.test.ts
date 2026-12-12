import { describe, expect, it } from 'vitest';

import type { GroupingRow } from '../src/catalog.js';
import { computeGroups } from '../src/grouping.js';

const options = { burstSeconds: 3, similarDistance: 10 };

/** Builds a grouping row with defaults. */
function row(id: number, overrides: Partial<GroupingRow> = {}): GroupingRow {
  return {
    id,
    sha256: `sha-${id}`,
    takenAt: '2024-05-12T10:00:00',
    dhash: '0000000000000000',
    sharpness: 100,
    pixels: 1_000_000,
    ...overrides,
  };
}

describe('computeGroups', () => {
  it('maps exact copies to the photo with the smallest id', () => {
    const { duplicates } = computeGroups(
      [row(3, { sha256: 'same' }), row(1, { sha256: 'same' }), row(2, { sha256: 'same' }), row(4)],
      options,
    );

    expect([...duplicates]).toEqual([
      [2, 1],
      [3, 1],
    ]);
  });

  it('groups close shots that look alike and marks the sharpest as best', () => {
    const { groups } = computeGroups(
      [
        row(1, { takenAt: '2024-05-12T10:00:00', sharpness: 50 }),
        row(2, { takenAt: '2024-05-12T10:00:01', sharpness: 300, dhash: '0000000000000003' }),
        row(3, { takenAt: '2024-05-12T10:00:03', sharpness: 120, dhash: '000000000000000f' }),
        row(4, { takenAt: '2024-05-12T10:00:30' }),
      ],
      options,
    );

    expect(groups.get(1)).toEqual({ groupId: 1, best: false });
    expect(groups.get(2)).toEqual({ groupId: 1, best: true });
    expect(groups.get(3)).toEqual({ groupId: 1, best: false });
    expect(groups.has(4)).toBe(false);
  });

  it('splits a burst when the picture changes', () => {
    const { groups } = computeGroups(
      [
        row(1, { takenAt: '2024-05-12T10:00:00' }),
        row(2, { takenAt: '2024-05-12T10:00:01', dhash: 'ffffffffffffffff' }),
      ],
      options,
    );

    expect(groups.size).toBe(0);
  });

  it('leaves exact copies and undated photos out of the bursts', () => {
    const { groups } = computeGroups(
      [row(1, { sha256: 'same' }), row(2, { sha256: 'same' }), row(3, { takenAt: null })],
      options,
    );

    expect(groups.size).toBe(0);
  });

  it('prefers the larger photo when the sharpness is equal', () => {
    const { groups } = computeGroups(
      [row(1, { pixels: 100 }), row(2, { takenAt: '2024-05-12T10:00:01', pixels: 200 })],
      options,
    );

    expect(groups.get(2)?.best).toBe(true);
  });
});
