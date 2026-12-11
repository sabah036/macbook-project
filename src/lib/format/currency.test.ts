import { describe, expect, it } from 'vitest';
import { calculateMargin, formatBDT, formatBDTCompact } from '@/lib/format/currency';

describe('currency & margin', () => {
  it('formats BDT using Bangladeshi grouping (1,25,000)', () => {
    expect(formatBDT(125000)).toBe('৳1,25,000');
    expect(formatBDT(95000)).toBe('৳95,000');
    expect(formatBDT(null)).toBe('—');
  });

  it('computes margin using discount price when present', () => {
    const m = calculateMargin(125000, 100000, 120000);
    expect(m).toEqual({ profit: 20000, marginPct: 16.7 });
  });
});

describe('formatBDTCompact', () => {
  it('uses k, lakh and crore', () => {
    expect(formatBDTCompact(950)).toBe('৳950');
    expect(formatBDTCompact(95000)).toBe('৳95k');
    expect(formatBDTCompact(150000)).toBe('৳1.5L');
    expect(formatBDTCompact(1200000)).toBe('৳12L');
    expect(formatBDTCompact(125000)).toBe('৳1.25L');
    expect(formatBDTCompact(197000)).toBe('৳1.97L');
    expect(formatBDTCompact(12000000)).toBe('৳1.2Cr');
  });
});

import { parseBDT } from '@/lib/format/currency';
describe('parseBDT', () => {
  it('reads plain, comma, k and lakh amounts', () => {
    expect(parseBDT('95000')).toBe(95000);
    expect(parseBDT('1,20,000')).toBe(120000);
    expect(parseBDT('95k')).toBe(95000);
    expect(parseBDT('1.2L')).toBe(120000);
    expect(parseBDT('1.5 lakh')).toBe(150000);
    expect(parseBDT('৳ 99,999')).toBe(99999);
  });
  it('rejects junk and zero', () => {
    expect(parseBDT('')).toBeNull();
    expect(parseBDT('abc')).toBeNull();
    expect(parseBDT('0')).toBeNull();
  });
});
