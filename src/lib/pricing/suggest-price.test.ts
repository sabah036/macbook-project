import { describe, expect, it } from 'vitest';
import { checkPrice, suggestPrice } from './suggest-price';

describe('suggestPrice', () => {
  it('matches the Python model for an M1 Air, mint, 8/256, 2020', () => {
    const r = suggestPrice({
      chip: 'M1',
      familyIsPro: false,
      displayIn: 13.3,
      ramGb: 8,
      storageGb: 256,
      releaseYear: 2020,
      conditionGrade: 'mint',
      maxCapacityPct: 95,
      cycleCount: 100,
      hasBox: false,
    });
    expect(r.price).toBe(68_500); // cross-checked against ml/results/price_model_ridge.json in Python
  });

  it('matches the Python model for an M4 Pro 14", grade B, 16/512, missing battery data', () => {
    const r = suggestPrice({
      chip: 'M4 Pro',
      familyIsPro: true,
      displayIn: 14.2,
      ramGb: 16,
      storageGb: 512,
      releaseYear: 2024,
      conditionGrade: 'grade_b',
      maxCapacityPct: null,
      cycleCount: null,
      hasBox: true,
    });
    expect(r.price).toBe(169_500);
  });

  it('gives a higher price for better condition, other things equal', () => {
    const base = {
      chip: 'M2',
      familyIsPro: false,
      displayIn: 13.6,
      ramGb: 8,
      storageGb: 256,
      releaseYear: 2022,
      maxCapacityPct: 90,
      cycleCount: 200,
      hasBox: false,
    };
    const mint = suggestPrice({ ...base, conditionGrade: 'mint' });
    const gradeB = suggestPrice({ ...base, conditionGrade: 'grade_b' });
    expect(mint.price).toBeGreaterThan(gradeB.price);
  });

  it('gives a higher price for more RAM and more storage', () => {
    const base = {
      chip: 'M3',
      familyIsPro: false,
      displayIn: 13.6,
      releaseYear: 2023,
      conditionGrade: 'grade_a' as const,
      maxCapacityPct: 95,
      cycleCount: 50,
      hasBox: false,
    };
    const small = suggestPrice({ ...base, ramGb: 8, storageGb: 256 });
    const big = suggestPrice({ ...base, ramGb: 16, storageGb: 512 });
    expect(big.price).toBeGreaterThan(small.price);
  });

  it('gives a lower price for an older unit, other things equal', () => {
    const base = {
      chip: 'M1',
      familyIsPro: false,
      displayIn: 13.3,
      ramGb: 8,
      storageGb: 256,
      conditionGrade: 'grade_a' as const,
      maxCapacityPct: 90,
      cycleCount: 150,
      hasBox: false,
    };
    const newer = suggestPrice({ ...base, releaseYear: 2024 });
    const older = suggestPrice({ ...base, releaseYear: 2020 });
    expect(newer.price).toBeGreaterThan(older.price);
  });

  it('suggests a sensible low-high band around the price', () => {
    const r = suggestPrice({
      chip: 'M2',
      familyIsPro: false,
      displayIn: 13.6,
      ramGb: 8,
      storageGb: 256,
      releaseYear: 2022,
      conditionGrade: 'grade_a',
      maxCapacityPct: 92,
      cycleCount: 150,
      hasBox: false,
    });
    expect(r.low).toBeLessThan(r.price);
    expect(r.high).toBeGreaterThan(r.price);
  });
});

describe('checkPrice', () => {
  const unit = {
    chip: 'M1',
    familyIsPro: false,
    displayIn: 13.3,
    ramGb: 8,
    storageGb: 256,
    releaseYear: 2020,
    conditionGrade: 'grade_a' as const,
    maxCapacityPct: 90,
    cycleCount: 200,
    hasBox: false,
  };

  it('flags a price far above the suggestion as too expensive', () => {
    const r = checkPrice(unit, suggestPrice(unit).price * 2);
    expect(r.warning).toBe('too_expensive');
  });

  it('flags a price far below the suggestion as too cheap', () => {
    const r = checkPrice(unit, suggestPrice(unit).price * 0.4);
    expect(r.warning).toBe('too_cheap');
  });

  it('does not warn on a price close to the suggestion', () => {
    const r = checkPrice(unit, suggestPrice(unit).price);
    expect(r.warning).toBeNull();
  });

  it('does not flag "too cheap" for a grade-C (faulty) unit priced well below suggestion', () => {
    const faulty = { ...unit, conditionGrade: 'grade_c' as const };
    const r = checkPrice(faulty, suggestPrice(faulty).price * 0.4);
    expect(r.warning).toBeNull();
  });

  it('still flags "too expensive" for a grade-C unit priced like a healthy one', () => {
    const faulty = { ...unit, conditionGrade: 'grade_c' as const };
    const r = checkPrice(faulty, suggestPrice(faulty).price * 2);
    expect(r.warning).toBe('too_expensive');
  });
});
