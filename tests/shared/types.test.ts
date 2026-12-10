import { describe, expect, it } from 'vitest';
import { defaultData, isData, MAX_PERIODS, type Entry } from '../../shared/types';

const withEntry = (entry: unknown) => ({ ...defaultData(), entries: { '2026-10-06': entry as Entry } });
const range = { mode: 'range', start: '08:00', end: '12:00', breakMin: 0 };

describe('isData: range entries', () => {
  it('accepts a range with or without extra periods', () => {
    expect(isData(withEntry(range))).toBe(true);
    expect(isData(withEntry({ ...range, extra: [{ start: '16:00', end: '18:00' }] }))).toBe(true);
    expect(isData(withEntry({ ...range, extra: [{ start: '16:00', end: '' }] }))).toBe(true);
  });

  it('accepts later inputs of either mode, on total and range entries', () => {
    const extra = [
      { mode: 'range', start: '16:00', end: '18:00' },
      { mode: 'total', minutes: 45 },
      { mode: 'total', minutes: null },
    ];
    expect(isData(withEntry({ ...range, extra }))).toBe(true);
    expect(isData(withEntry({ mode: 'total', minutes: 60, extra }))).toBe(true);
    expect(isData(withEntry({ mode: 'total', minutes: null, extra }))).toBe(true);
  });

  it.each([
    ['not an array', { start: '16:00', end: '18:00' }],
    ['a bad time', [{ start: '4pm', end: '18:00' }]],
    ['a missing end', [{ start: '16:00' }]],
    ['a non-object period', ['16:00-18:00']],
    ['a total without minutes', [{ mode: 'total' }]],
    ['an unknown mode', [{ mode: 'off', start: '16:00', end: '18:00' }]],
    ['too many periods', Array.from({ length: MAX_PERIODS }, () => ({ start: '16:00', end: '17:00' }))],
  ])('rejects extra periods that are %s', (_, extra) => {
    expect(isData(withEntry({ ...range, extra }))).toBe(false);
    expect(isData(withEntry({ mode: 'total', minutes: 60, extra }))).toBe(false);
  });
});
