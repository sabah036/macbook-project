import { describe, expect, it } from 'vitest';
import { normalizeIdentifier } from './identifier';

describe('normalizeIdentifier', () => {
  it('turns spoken MB-codes back into the stored form', () => {
    expect(normalizeIdentifier('M B 2612 588')).toBe('MB-2612-588');
    expect(normalizeIdentifier('MB2612014')).toBe('MB-2612-014');
    expect(normalizeIdentifier('mb-2612-014')).toBe('MB-2612-014');
    expect(normalizeIdentifier('NB 2612 014')).toBe('MB-2612-014');
    expect(normalizeIdentifier('E M B 2612-014')).toBe('MB-2612-014');
  });

  it('joins a serial number spelled out with spaces', () => {
    expect(normalizeIdentifier('C 0 2 X Y 1 2 3 A B C')).toBe('C02XY123ABC');
    expect(normalizeIdentifier('dy35 774 33')).toBe('DY3577433');
  });

  it('leaves serials, model text and other queries alone', () => {
    expect(normalizeIdentifier('DY3577433')).toBe('DY3577433');
    expect(normalizeIdentifier('M4 Pro 14')).toBe('M4 Pro 14');
    expect(normalizeIdentifier('MacBook Air 13')).toBe('MacBook Air 13');
    expect(normalizeIdentifier('air 16gb 512')).toBe('air 16gb 512');
  });
});
