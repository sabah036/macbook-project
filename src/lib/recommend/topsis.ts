/**
 * TOPSIS (Technique for Order of Preference by Similarity to Ideal Solution),
 * Hwang & Yoon (1981). Ranks alternatives by how close they are to the best
 * possible value on every criterion and how far from the worst.
 *
 *   r_ij = x_ij / sqrt(sum_i x_ij^2)          vector normalisation
 *   v_ij = w_j * r_ij                          weighting
 *   A+   = best v_j  (max for benefit, min for cost criteria)
 *   A-   = worst v_j
 *   S_i± = sqrt(sum_j (v_ij - A±_j)^2)
 *   C_i  = S_i- / (S_i+ + S_i-)                closeness, 1 = ideal
 *
 * Pure and deterministic so it can be unit-tested and reported in the thesis.
 */

export type CriterionType = 'benefit' | 'cost';

export interface Criterion<K extends string = string> {
  key: K;
  label: string;
  type: CriterionType;
  weight: number;
}

export interface Alternative<K extends string = string> {
  id: string;
  values: Record<K, number | null>;
}

export interface CriterionDetail {
  key: string;
  label: string;
  value: number;
  /** Weighted normalised score v_ij */
  weighted: number;
  /** 0 = worst in this group, 1 = best in this group */
  relative: number;
  /** True when the value was missing and filled with the group median */
  imputed: boolean;
}

export interface RankedAlternative {
  id: string;
  rank: number;
  /** Closeness coefficient C_i in [0, 1] */
  score: number;
  distanceToIdeal: number;
  distanceToWorst: number;
  details: CriterionDetail[];
  /** Criteria (by weight) where this alternative is best or near-best */
  strengths: string[];
  /** Criteria (by weighted gap) where it is furthest from the ideal */
  weaknesses: string[];
}

function median(xs: number[]) {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

/** Scale weights so they sum to 1; negative or NaN weights count as 0. */
export function normaliseWeights<K extends string>(criteria: Criterion<K>[]): Criterion<K>[] {
  const clean = criteria.map((c) => ({ ...c, weight: Number.isFinite(c.weight) && c.weight > 0 ? c.weight : 0 }));
  const total = clean.reduce((s, c) => s + c.weight, 0);
  if (total <= 0) return clean.map((c) => ({ ...c, weight: 1 / clean.length }));
  return clean.map((c) => ({ ...c, weight: c.weight / total }));
}

export function topsis<K extends string>(
  alternatives: Alternative<K>[],
  rawCriteria: Criterion<K>[],
): RankedAlternative[] {
  if (!alternatives.length) return [];
  const criteria = normaliseWeights(rawCriteria);

  // Missing values: fill with the median of the others, so a unit is neither
  // rewarded nor punished for an unknown field. Flag it so the UI can say so.
  const filled = alternatives.map((a) => ({ id: a.id, values: {} as Record<string, number>, imputed: {} as Record<string, boolean> }));
  for (const c of criteria) {
    const known = alternatives.map((a) => a.values[c.key]).filter((v): v is number => v != null && Number.isFinite(v));
    const fallback = median(known);
    alternatives.forEach((a, i) => {
      const v = a.values[c.key];
      const ok = v != null && Number.isFinite(v);
      filled[i].values[c.key] = ok ? (v as number) : fallback;
      filled[i].imputed[c.key] = !ok;
    });
  }

  // Normalise and weight
  const weighted = filled.map(() => ({} as Record<string, number>));
  const best: Record<string, number> = {};
  const worst: Record<string, number> = {};
  for (const c of criteria) {
    const norm = Math.sqrt(filled.reduce((s, a) => s + a.values[c.key] ** 2, 0));
    const col = filled.map((a) => (norm === 0 ? 0 : (a.values[c.key] / norm) * c.weight));
    col.forEach((v, i) => (weighted[i][c.key] = v));
    best[c.key] = c.type === 'benefit' ? Math.max(...col) : Math.min(...col);
    worst[c.key] = c.type === 'benefit' ? Math.min(...col) : Math.max(...col);
  }

  const scored = filled.map((a, i) => {
    let plus = 0;
    let minus = 0;
    for (const c of criteria) {
      plus += (weighted[i][c.key] - best[c.key]) ** 2;
      minus += (weighted[i][c.key] - worst[c.key]) ** 2;
    }
    const sPlus = Math.sqrt(plus);
    const sMinus = Math.sqrt(minus);
    // All alternatives identical (or only one): every one is as good as the ideal.
    const score = sPlus + sMinus === 0 ? 1 : sMinus / (sPlus + sMinus);

    const details: CriterionDetail[] = criteria.map((c) => {
      const span = best[c.key] - worst[c.key];
      return {
        key: c.key,
        label: c.label,
        value: a.values[c.key],
        weighted: weighted[i][c.key],
        relative: span === 0 ? 1 : (weighted[i][c.key] - worst[c.key]) / span,
        imputed: a.imputed[c.key],
      };
    });

    const meaningful = criteria.filter((c) => c.weight >= 0.05 && best[c.key] !== worst[c.key]);
    const strengths = meaningful
      .filter((c) => details.find((d) => d.key === c.key)!.relative >= 0.9)
      .sort((x, y) => y.weight - x.weight)
      .slice(0, 3)
      .map((c) => c.label);
    const weaknesses = meaningful
      .map((c) => ({ c, gap: Math.abs(weighted[i][c.key] - best[c.key]) }))
      .filter((g) => details.find((d) => d.key === g.c.key)!.relative <= 0.4)
      .sort((x, y) => y.gap - x.gap)
      .slice(0, 2)
      .map((g) => g.c.label);

    return { id: a.id, rank: 0, score, distanceToIdeal: sPlus, distanceToWorst: sMinus, details, strengths, weaknesses };
  });

  scored.sort((x, y) => y.score - x.score || x.distanceToIdeal - y.distanceToIdeal);
  scored.forEach((s, i) => (s.rank = i + 1));
  return scored;
}
