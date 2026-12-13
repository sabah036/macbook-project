import type { ConditionGrade } from '@/types/inventory';
import { topsis, type Criterion, type RankedAlternative } from '@/lib/recommend/topsis';
import { matchesCondition, type ConditionFilter } from '@/lib/units/condition';

/**
 * Buyer recommendation: rank the MacBooks in stock for a buyer's budget and
 * use, with TOPSIS. Criteria and weights are documented here so the report
 * can quote them exactly.
 */

export type CriterionKey =
  | 'price'
  | 'chip_gen'
  | 'cpu_cores'
  | 'gpu_cores'
  | 'ram_gb'
  | 'storage_gb'
  | 'battery'
  | 'condition'
  | 'display_in';

export type UseCase = 'everyday' | 'developer' | 'creative' | 'value';

export const USE_CASES: Record<UseCase, { label: string; description: string }> = {
  everyday: { label: 'Student / office', description: 'Study, browsing, documents, long battery life' },
  developer: { label: 'Developer', description: 'Coding, containers, many apps open: memory and CPU first' },
  creative: { label: 'Photo / video', description: 'Editing and rendering: GPU, memory, storage and a big screen' },
  value: { label: 'Best value', description: 'Lowest price that is still in good shape' },
};

const LABELS: Record<CriterionKey, string> = {
  price: 'Price',
  chip_gen: 'Chip generation',
  cpu_cores: 'CPU cores',
  gpu_cores: 'GPU cores',
  ram_gb: 'Memory',
  storage_gb: 'Storage',
  battery: 'Battery health',
  condition: 'Condition',
  display_in: 'Screen size',
};

/** Weights per use case; each row sums to 1. Price is the only cost criterion. */
export const WEIGHTS: Record<UseCase, Record<CriterionKey, number>> = {
  everyday: { price: 0.3, battery: 0.15, condition: 0.1, chip_gen: 0.1, ram_gb: 0.1, storage_gb: 0.1, cpu_cores: 0.05, gpu_cores: 0, display_in: 0.1 },
  developer: { price: 0.15, ram_gb: 0.25, cpu_cores: 0.2, chip_gen: 0.1, storage_gb: 0.1, battery: 0.08, condition: 0.05, gpu_cores: 0.02, display_in: 0.05 },
  creative: { price: 0.1, gpu_cores: 0.2, ram_gb: 0.2, cpu_cores: 0.15, storage_gb: 0.15, display_in: 0.1, chip_gen: 0.05, battery: 0.03, condition: 0.02 },
  value: { price: 0.45, battery: 0.15, condition: 0.1, chip_gen: 0.1, ram_gb: 0.1, storage_gb: 0.05, cpu_cores: 0.05, gpu_cores: 0, display_in: 0 },
};

export function criteriaFor(useCase: UseCase): Criterion<CriterionKey>[] {
  return (Object.keys(LABELS) as CriterionKey[]).map((key) => ({
    key,
    label: LABELS[key],
    type: key === 'price' ? 'cost' : 'benefit',
    weight: WEIGHTS[useCase][key],
  }));
}

/** Condition as an ordinal score: sealed (new) is best. */
export const CONDITION_SCORE: Record<string, number> = { sealed: 5, mint: 4, grade_a: 3, grade_b: 2, grade_c: 1 };

/** "M4 Pro" → 4, "Apple M2" → 2; Intel or unknown → null. */
export function chipGeneration(chip: string | null | undefined): number | null {
  const m = chip?.match(/\bM(\d+)\b/i);
  return m ? Number(m[1]) : null;
}

export interface StockUnit {
  id: string;
  internal_code: string;
  model_family: string | null;
  display_in: number | null;
  chip: string | null;
  cpu_cores: number | null;
  gpu_cores: number | null;
  ram_gb: number | null;
  storage_gb: number | null;
  max_capacity_pct: number | null;
  cycle_count: number | null;
  condition_grade: ConditionGrade | null;
  selling_price: number | null;
  discount_price: number | null;
}

export const effectivePrice = (u: StockUnit) => Number(u.discount_price ?? u.selling_price ?? 0) || null;

export function toCriteriaValues(u: StockUnit): Record<CriterionKey, number | null> {
  const sealed = u.condition_grade === 'sealed';
  return {
    price: effectivePrice(u),
    chip_gen: chipGeneration(u.chip),
    cpu_cores: u.cpu_cores,
    gpu_cores: u.gpu_cores,
    ram_gb: u.ram_gb,
    storage_gb: u.storage_gb,
    // A sealed MacBook's battery is new; a used one without a reading is unknown (median-filled).
    battery: sealed ? 100 : u.max_capacity_pct,
    condition: u.condition_grade ? CONDITION_SCORE[u.condition_grade] ?? null : null,
    display_in: u.display_in == null ? null : Number(u.display_in),
  };
}

export interface BuyerRequest {
  useCase: UseCase;
  budget?: number | null;
  family?: 'MacBook Air' | 'MacBook Pro' | null;
  minRam?: number | null;
  minStorage?: number | null;
  /** Grade C units (faulty, for parts) are left out unless asked for. */
  includeFaulty?: boolean;
  /** 'new' = sealed only, 'used' = pre-owned only, 'any' (default) = both. */
  condition?: ConditionFilter | null;
}

/** Hard requirements first (budget, family, minimums), then TOPSIS on what is left. */
export function filterForBuyer(units: StockUnit[], req: BuyerRequest) {
  return units.filter((u) => {
    const price = effectivePrice(u);
    if (!price) return false;
    if (!req.includeFaulty && u.condition_grade === 'grade_c') return false;
    if (!matchesCondition(u.condition_grade, req.condition)) return false;
    if (req.budget && price > req.budget) return false;
    if (req.family && u.model_family !== req.family) return false;
    if (req.minRam && (u.ram_gb ?? 0) < req.minRam) return false;
    if (req.minStorage && (u.storage_gb ?? 0) < req.minStorage) return false;
    return true;
  });
}

export function recommendForBuyer(
  units: StockUnit[],
  req: BuyerRequest,
): { ranked: (RankedAlternative & { unit: StockUnit })[]; considered: number; excluded: number } {
  const eligible = filterForBuyer(units, req);
  const ranked = topsis(
    eligible.map((u) => ({ id: u.id, values: toCriteriaValues(u) })),
    criteriaFor(req.useCase),
  );
  const byId = new Map(eligible.map((u) => [u.id, u]));
  return {
    ranked: ranked.map((r) => ({ ...r, unit: byId.get(r.id)! })),
    considered: eligible.length,
    excluded: units.length - eligible.length,
  };
}
