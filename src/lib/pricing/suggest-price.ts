/**
 * Suggested price for a used MacBook, ported from the ridge-regression model trained in
 * ml/price_experiment.py (151 Bikroy asking prices, leave-one-out MAE ৳9,050 vs ৳15,247 for the
 * median-of-same-config baseline; see ml/results/README.md). Pure, deterministic, no network call.
 *
 * The model predicts ln(price); a feature's effect is (coefficient / scale), applied to
 * (value - mean), standard-scaler style, matching scripts/price_experiment.py's sklearn pipeline.
 *
 * `age_years` is computed against `now_year` frozen at training time (Dec 2026), not the live
 * date, so predictions stay reproducible and testable. The model as a whole goes stale with time
 * regardless (it reflects one market snapshot); re-run ml/price_experiment.py on a newer dataset
 * and replace price_model_ridge.json when prices have clearly moved, rather than patching the age.
 */
import model from '../../../ml/results/price_model_ridge.json';
import type { ConditionGrade } from '@/types/inventory';

export interface PriceInput {
  chip: string; // e.g. "M1", "M2 Pro", "M3 Max"
  familyIsPro: boolean; // MacBook Pro vs MacBook Air
  displayIn: number;
  ramGb: number;
  storageGb: number;
  releaseYear: number;
  conditionGrade: ConditionGrade;
  maxCapacityPct: number | null; // battery health
  cycleCount: number | null;
  hasBox: boolean;
}

export interface PriceSuggestion {
  price: number; // BDT, rounded to the nearest 500
  low: number; // ~ -1 robust SD
  high: number; // ~ +1 robust SD
  warning: 'too_cheap' | 'too_expensive' | null;
}

const FEATURES = model.features as string[];
const MEAN = model.mean as number[];
const SCALE = model.scale as number[];
const COEF = model.coef as number[];
const INTERCEPT = model.intercept as number;
const FILL = model.fill as { battery_pct: number; cycle_count: number };
const NOW_YEAR = model.now_year as number;
const WARNING_SD = model.warning_sd as number;
const WARNING_Z = model.warning_z as number;

function chipGenerationOf(chip: string): number {
  const m = /M(\d)/.exec(chip);
  return m ? Number(m[1]) : 1;
}

function chipTierOf(chip: string): number {
  if (/max/i.test(chip)) return 2;
  if (/pro/i.test(chip)) return 1;
  return 0;
}

/** The ad-text wording the model learned from (e.g. "like new", "dent") has no equivalent free
 * text at intake; the shop's own condition grade is the closest signal, so it stands in. */
function featuresOf(u: PriceInput): Record<string, number> {
  const batteryMissing = u.maxCapacityPct == null;
  const cyclesMissing = u.cycleCount == null;
  return {
    chip_gen: chipGenerationOf(u.chip),
    chip_tier: chipTierOf(u.chip),
    is_pro_model: u.familyIsPro ? 1 : 0,
    display_in: u.displayIn,
    log2_ram: Math.log2(u.ramGb),
    log2_storage: Math.log2(u.storageGb),
    age_years: NOW_YEAR - u.releaseYear,
    battery_pct: batteryMissing ? FILL.battery_pct : u.maxCapacityPct!,
    cycle_count: cyclesMissing ? FILL.cycle_count : u.cycleCount!,
    battery_missing: batteryMissing ? 1 : 0,
    cycles_missing: cyclesMissing ? 1 : 0,
    like_new: u.conditionGrade === 'mint' ? 1 : 0,
    wear_mentioned: u.conditionGrade === 'grade_b' || u.conditionGrade === 'grade_c' ? 1 : 0,
    with_box: u.hasBox ? 1 : 0,
    refurbished: 0, // the training data had exactly 1 refurbished ad; its coefficient is noise (see ml/results/README.md)
  };
}

function predictLog(u: PriceInput): number {
  const f = featuresOf(u);
  let logPrice = INTERCEPT;
  FEATURES.forEach((name, i) => {
    logPrice += ((f[name] - MEAN[i]) / SCALE[i]) * COEF[i];
  });
  return logPrice;
}

const roundTo = (n: number, step: number) => Math.round(n / step) * step;

/** Suggested price for a used MacBook described by its specs and condition. */
export function suggestPrice(u: PriceInput): PriceSuggestion {
  const logPrice = predictLog(u);
  const price = roundTo(Math.exp(logPrice), 500);
  const low = roundTo(Math.exp(logPrice - WARNING_SD), 500);
  const high = roundTo(Math.exp(logPrice + WARNING_SD), 500);
  return { price, low, high, warning: null };
}

/**
 * Flags an entered price that is far (> warning_z robust standard deviations, in log space) from
 * the suggested price. A grade-C (faulty/for-parts) unit is expected to sell below the suggestion,
 * so "too cheap" is not flagged for it; "too expensive" still is.
 */
export function checkPrice(u: PriceInput, enteredPrice: number): PriceSuggestion {
  const logPrice = predictLog(u);
  const logEntered = Math.log(enteredPrice);
  const z = (logEntered - logPrice) / WARNING_SD;
  const suggestion = suggestPrice(u);
  if (z > WARNING_Z) return { ...suggestion, warning: 'too_expensive' };
  if (z < -WARNING_Z && u.conditionGrade !== 'grade_c') return { ...suggestion, warning: 'too_cheap' };
  return suggestion;
}
