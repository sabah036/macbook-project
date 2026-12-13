/**
 * New vs pre-owned, shown as a label everywhere a MacBook appears (Stock, unit page,
 * Buyer match). "New" means a factory-sealed unit; anything else is pre-owned (used).
 */
export type ConditionKind = 'new' | 'used';
export type ConditionFilter = 'any' | ConditionKind;

const GRADE_LABEL: Record<string, string> = {
  mint: 'Mint',
  grade_a: 'Grade A',
  grade_b: 'Grade B',
  grade_c: 'Grade C',
};

export function conditionKind(grade: string | null | undefined): ConditionKind {
  return grade === 'sealed' ? 'new' : 'used';
}

/** { kind, label: 'New' | 'Pre-owned', grade: 'Grade B' | null } */
export function conditionLabel(grade: string | null | undefined) {
  const kind = conditionKind(grade);
  return {
    kind,
    label: kind === 'new' ? 'New' : 'Pre-owned',
    grade: kind === 'used' ? GRADE_LABEL[grade ?? ''] ?? null : null,
  };
}

export function matchesCondition(grade: string | null | undefined, filter: ConditionFilter | null | undefined) {
  return !filter || filter === 'any' || conditionKind(grade) === filter;
}

export function parseConditionFilter(v: unknown): ConditionFilter {
  return v === 'new' || v === 'used' ? v : 'any';
}
