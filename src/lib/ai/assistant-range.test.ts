import { describe, expect, it } from 'vitest';
import { dhakaRange } from '@/lib/ai/assistant-tools';

describe('dhakaRange', () => {
  const now = new Date('2026-12-10T08:00:00Z'); // 14:00 in Dhaka

  it('defaults to this month up to the end of today (Dhaka)', () => {
    expect(dhakaRange(undefined, undefined, now)).toMatchObject({
      start: '2026-11-30T18:00:00.000Z',
      end: '2026-12-10T17:59:59.999Z',
    });
  });

  it('includes the whole last day when given bare dates', () => {
    const r = dhakaRange('2026-12-10', '2026-12-10', now);
    expect(new Date('2026-12-10T12:00:00Z') <= new Date(r.end)).toBe(true);
    expect(r.start).toBe('2026-12-09T18:00:00.000Z');
  });

  it('accepts full ISO timestamps by their date part', () => {
    expect(dhakaRange('2026-12-01T00:00:00Z', '2026-12-05T00:00:00Z', now).end).toBe('2026-12-05T17:59:59.999Z');
  });
});
