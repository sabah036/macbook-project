import { describe, expect, it } from 'vitest';
import { checkedPriceFor, suggestedPriceFor, type PricableUnit } from './used-price';

const base: PricableUnit = {
  chip: 'M1',
  model_family: 'MacBook Air',
  display_in: 13.3,
  ram_gb: 8,
  storage_gb: 256,
  release_label: 'M1, 2020',
  condition_grade: 'grade_a',
  max_capacity_pct: 90,
  cycle_count: 150,
  accessories: [],
  notes: null,
};

describe('suggestedPriceFor', () => {
  it('gives no suggestion for Intel Macs (the model only knows Apple silicon)', () => {
    expect(suggestedPriceFor({ ...base, chip: 'Intel i5', release_label: '2020' })).toBeNull();
    expect(checkedPriceFor({ ...base, chip: 'Intel Core i7', release_label: '2019' }, 20000)).toBeNull();
    expect(suggestedPriceFor({ ...base, chip: 'Apple M2 Pro' })).not.toBeNull();
  });

  it('suggests a price once chip, display, memory, storage, year and condition are known', () => {
    const r = suggestedPriceFor(base);
    expect(r).not.toBeNull();
    expect(r!.price).toBeGreaterThan(0);
  });

  it('parses the release year out of a free-text release label', () => {
    const a = suggestedPriceFor({ ...base, release_label: 'M1, 2020' });
    const b = suggestedPriceFor({ ...base, release_label: '2020' });
    expect(a!.price).toBe(b!.price);
  });

  it('reads "box" out of the accessories list (the model\'s with_box effect is small, not necessarily positive)', () => {
    const withBox = suggestedPriceFor({ ...base, accessories: ['box', 'charger'] });
    const without = suggestedPriceFor({ ...base, accessories: ['charger'] });
    expect(withBox!.price).not.toBe(without!.price);
  });

  it('treats model_family other than "MacBook Pro" as an Air', () => {
    const air = suggestedPriceFor({ ...base, model_family: 'MacBook Air' });
    const alsoAir = suggestedPriceFor({ ...base, model_family: null });
    expect(air!.price).toBe(alsoAir!.price);
  });

  it('returns null for a sealed unit (that is the market-price lookup\'s job, not this model\'s)', () => {
    expect(suggestedPriceFor({ ...base, condition_grade: 'sealed' })).toBeNull();
  });

  it('returns null while specs are still incomplete', () => {
    expect(suggestedPriceFor({ ...base, chip: null })).toBeNull();
    expect(suggestedPriceFor({ ...base, ram_gb: null })).toBeNull();
    expect(suggestedPriceFor({ ...base, storage_gb: null })).toBeNull();
    expect(suggestedPriceFor({ ...base, display_in: null })).toBeNull();
    expect(suggestedPriceFor({ ...base, condition_grade: null })).toBeNull();
  });

  it('returns null when no year can be found in the release label', () => {
    expect(suggestedPriceFor({ ...base, release_label: 'base model' })).toBeNull();
    expect(suggestedPriceFor({ ...base, release_label: null })).toBeNull();
  });
});

describe('checkedPriceFor', () => {
  it('flags an entered price far below the suggestion', () => {
    const suggestion = suggestedPriceFor(base)!;
    const r = checkedPriceFor(base, Math.round(suggestion.price * 0.4));
    expect(r!.warning).toBe('too_cheap');
  });

  it('returns just the suggestion, unflagged, when no price has been entered yet', () => {
    const r = checkedPriceFor(base, null);
    expect(r!.warning).toBeNull();
  });
});
