/**
 * Turns a used unit's stored fields into the suggest-price model's input, the way buyer.ts turns
 * a StockUnit into TOPSIS criteria. Returns null when a unit doesn't have enough specs yet (still
 * mid-intake) or isn't a used unit the price model applies to (sealed units have their own
 * search-grounded market-price lookup, see src/lib/ai/market-price.ts).
 */
import { checkPrice, suggestPrice, type PriceSuggestion } from './suggest-price';
import type { ConditionGrade } from '@/types/inventory';

export interface PricableUnit {
  chip: string | null;
  model_family: string | null;
  display_in: number | null;
  ram_gb: number | null;
  storage_gb: number | null;
  release_label: string | null;
  condition_grade: ConditionGrade | null;
  max_capacity_pct: number | null;
  cycle_count: number | null;
  accessories: string[] | null;
  notes: string | null;
}

function releaseYearOf(label: string | null): number | null {
  const m = label ? /\b(20\d{2})\b/.exec(label) : null;
  return m ? Number(m[1]) : null;
}

/** Suggested price for a used unit, or null if it doesn't have enough specs yet. */
export function suggestedPriceFor(unit: PricableUnit): PriceSuggestion | null {
  if (unit.condition_grade === 'sealed' || !unit.condition_grade) return null;
  const year = releaseYearOf(unit.release_label);
  // The model was trained only on Apple-silicon ads (M1 onwards); an Intel Mac would be priced as an M1.
  if (!unit.chip || !/\bM\d/.test(unit.chip)) return null;
  if (!unit.display_in || !unit.ram_gb || !unit.storage_gb || !year) return null;

  const input = {
    chip: unit.chip,
    familyIsPro: unit.model_family === 'MacBook Pro',
    displayIn: unit.display_in,
    ramGb: unit.ram_gb,
    storageGb: unit.storage_gb,
    releaseYear: year,
    conditionGrade: unit.condition_grade,
    maxCapacityPct: unit.max_capacity_pct,
    cycleCount: unit.cycle_count,
    hasBox: (unit.accessories ?? []).includes('box'),
  };
  return suggestPrice(input);
}

/** Like suggestedPriceFor, but also flags an entered price far from the suggestion. */
export function checkedPriceFor(unit: PricableUnit, enteredPrice: number | null): PriceSuggestion | null {
  const suggestion = suggestedPriceFor(unit);
  if (!suggestion || !enteredPrice) return suggestion;
  const year = releaseYearOf(unit.release_label)!;
  return checkPrice(
    {
      chip: unit.chip!,
      familyIsPro: unit.model_family === 'MacBook Pro',
      displayIn: unit.display_in!,
      ramGb: unit.ram_gb!,
      storageGb: unit.storage_gb!,
      releaseYear: year,
      conditionGrade: unit.condition_grade!,
      maxCapacityPct: unit.max_capacity_pct,
      cycleCount: unit.cycle_count,
      hasBox: (unit.accessories ?? []).includes('box'),
    },
    enteredPrice,
  );
}
