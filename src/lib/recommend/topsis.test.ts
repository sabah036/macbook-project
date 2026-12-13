import { describe, expect, it } from 'vitest';
import { normaliseWeights, topsis, type Criterion } from '@/lib/recommend/topsis';
import {
  WEIGHTS,
  chipGeneration,
  filterForBuyer,
  recommendForBuyer,
  toCriteriaValues,
  type StockUnit,
} from '@/lib/recommend/buyer';

type K = 'price' | 'ram';
const crit: Criterion<K>[] = [
  { key: 'price', label: 'Price', type: 'cost', weight: 0.5 },
  { key: 'ram', label: 'Memory', type: 'benefit', weight: 0.5 },
];

describe('topsis', () => {
  it('matches a hand-worked example (values computed independently)', () => {
    const r = topsis<K>(
      [
        { id: 'A', values: { price: 100, ram: 8 } },
        { id: 'B', values: { price: 150, ram: 16 } },
        { id: 'C', values: { price: 200, ram: 32 } },
      ],
      crit,
    );
    const by = Object.fromEntries(r.map((x) => [x.id, x]));
    expect(by.A.score).toBeCloseTo(0.361964, 5);
    expect(by.B.score).toBeCloseTo(0.376606, 5);
    expect(by.C.score).toBeCloseTo(0.638036, 5);
    expect(by.C.distanceToIdeal).toBeCloseTo(0.185695, 5);
    expect(by.C.distanceToWorst).toBeCloseTo(0.327327, 5);
    expect(r.map((x) => x.id)).toEqual(['C', 'B', 'A']);
    expect(r.map((x) => x.rank)).toEqual([1, 2, 3]);
  });

  it('ranks a dominating alternative first (cheaper and more memory)', () => {
    const r = topsis<K>(
      [
        { id: 'worse', values: { price: 200, ram: 8 } },
        { id: 'better', values: { price: 100, ram: 16 } },
      ],
      crit,
    );
    expect(r[0].id).toBe('better');
    expect(r[0].score).toBeCloseTo(1, 10);
    expect(r[1].score).toBeCloseTo(0, 10);
  });

  it('treats price as a cost: only price differs, cheapest wins', () => {
    const r = topsis<K>(
      [
        { id: 'dear', values: { price: 180, ram: 16 } },
        { id: 'cheap', values: { price: 120, ram: 16 } },
      ],
      crit,
    );
    expect(r[0].id).toBe('cheap');
  });

  it('gives score 1 to a single alternative and to identical ones', () => {
    expect(topsis<K>([{ id: 'only', values: { price: 100, ram: 8 } }], crit)[0].score).toBe(1);
    const same = topsis<K>(
      [
        { id: 'a', values: { price: 100, ram: 8 } },
        { id: 'b', values: { price: 100, ram: 8 } },
      ],
      crit,
    );
    expect(same.every((x) => x.score === 1)).toBe(true);
  });

  it('fills a missing value with the median and flags it', () => {
    const r = topsis<K>(
      [
        { id: 'a', values: { price: 100, ram: 8 } },
        { id: 'b', values: { price: 150, ram: null } },
        { id: 'c', values: { price: 200, ram: 32 } },
      ],
      crit,
    );
    const b = r.find((x) => x.id === 'b')!;
    const ram = b.details.find((d) => d.key === 'ram')!;
    expect(ram.value).toBe(20);
    expect(ram.imputed).toBe(true);
  });

  it('normalises weights to sum to 1 and ignores negative weights', () => {
    const w = normaliseWeights<K>([
      { ...crit[0], weight: 3 },
      { ...crit[1], weight: -1 },
    ]);
    expect(w[0].weight).toBe(1);
    expect(w[1].weight).toBe(0);
  });

  it('returns an empty list for no alternatives', () => {
    expect(topsis<K>([], crit)).toEqual([]);
  });
});

const unit = (over: Partial<StockUnit>): StockUnit => ({
  id: over.id ?? 'u',
  internal_code: 'MB-0000-000',
  model_family: 'MacBook Air',
  display_in: 13.6,
  chip: 'M2',
  cpu_cores: 8,
  gpu_cores: 8,
  ram_gb: 8,
  storage_gb: 256,
  max_capacity_pct: 90,
  cycle_count: 100,
  condition_grade: 'grade_a',
  selling_price: 100000,
  discount_price: null,
  ...over,
});

describe('buyer recommendation', () => {
  it('has weights that sum to 1 for every use case', () => {
    for (const w of Object.values(WEIGHTS)) {
      expect(Object.values(w).reduce((s, x) => s + x, 0)).toBeCloseTo(1, 10);
    }
  });

  it('reads the chip generation', () => {
    expect(chipGeneration('M4 Pro')).toBe(4);
    expect(chipGeneration('Apple M2')).toBe(2);
    expect(chipGeneration('Intel Core i5')).toBeNull();
  });

  it('uses the discount price and treats sealed batteries as 100%', () => {
    const v = toCriteriaValues(unit({ condition_grade: 'sealed', max_capacity_pct: null, discount_price: 90000 }));
    expect(v.price).toBe(90000);
    expect(v.battery).toBe(100);
    expect(v.condition).toBe(5);
  });

  it('applies budget, family and minimum memory before ranking', () => {
    const units = [
      unit({ id: 'over-budget', selling_price: 200000 }),
      unit({ id: 'pro', model_family: 'MacBook Pro' }),
      unit({ id: 'low-ram', ram_gb: 8 }),
      unit({ id: 'ok', ram_gb: 16 }),
      unit({ id: 'no-price', selling_price: null }),
    ];
    const kept = filterForBuyer(units, { useCase: 'everyday', budget: 150000, family: 'MacBook Air', minRam: 16 });
    expect(kept.map((u) => u.id)).toEqual(['ok']);
  });

  it('leaves out grade C (faulty) units unless asked for', () => {
    const units = [unit({ id: 'broken', condition_grade: 'grade_c', selling_price: 25000 }), unit({ id: 'ok' })];
    expect(filterForBuyer(units, { useCase: 'value' }).map((u) => u.id)).toEqual(['ok']);
    expect(filterForBuyer(units, { useCase: 'value', includeFaulty: true })).toHaveLength(2);
  });

  it('prefers more memory for a developer and the cheaper unit for best value', () => {
    const units = [
      unit({ id: 'cheap-8gb', ram_gb: 8, selling_price: 90000 }),
      unit({ id: 'dear-24gb', ram_gb: 24, selling_price: 130000 }),
    ];
    expect(recommendForBuyer(units, { useCase: 'developer' }).ranked[0].id).toBe('dear-24gb');
    expect(recommendForBuyer(units, { useCase: 'value' }).ranked[0].id).toBe('cheap-8gb');
  });

  it('keeps only new (sealed) or only pre-owned units when asked', () => {
    const units = [
      unit({ id: 'new-1', condition_grade: 'sealed', selling_price: 180000, max_capacity_pct: null }),
      unit({ id: 'new-2', condition_grade: 'sealed', selling_price: 160000, ram_gb: 24, max_capacity_pct: null }),
      unit({ id: 'used-a', condition_grade: 'grade_a', selling_price: 110000 }),
      unit({ id: 'used-b', condition_grade: 'grade_b', selling_price: 95000 }),
    ];
    const onlyNew = recommendForBuyer(units, { useCase: 'everyday', condition: 'new' });
    expect(onlyNew.ranked.map((r) => r.id).sort()).toEqual(['new-1', 'new-2']);
    expect(onlyNew.excluded).toBe(2);
    // Same condition and battery for every sealed unit: still a valid ranking (cheaper with more memory wins)
    expect(onlyNew.ranked[0].id).toBe('new-2');
    expect(onlyNew.ranked.every((r) => Number.isFinite(r.score))).toBe(true);

    const onlyUsed = recommendForBuyer(units, { useCase: 'everyday', condition: 'used' });
    expect(onlyUsed.ranked.map((r) => r.id).sort()).toEqual(['used-a', 'used-b']);

    expect(recommendForBuyer(units, { useCase: 'everyday', condition: 'any' }).considered).toBe(4);
    expect(recommendForBuyer(units, { useCase: 'everyday' }).considered).toBe(4);
  });
});
