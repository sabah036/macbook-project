import { describe, expect, it } from 'vitest';
import { conditionLabel, matchesCondition, parseConditionFilter } from './condition';

describe('condition labels', () => {
  it('calls a sealed unit New, with no grade', () => {
    expect(conditionLabel('sealed')).toEqual({ kind: 'new', label: 'New', grade: null });
  });
  it('calls graded units Pre-owned and keeps the grade', () => {
    expect(conditionLabel('grade_b')).toEqual({ kind: 'used', label: 'Pre-owned', grade: 'Grade B' });
    expect(conditionLabel('mint').grade).toBe('Mint');
  });
  it('treats a unit with no grade yet as Pre-owned without a grade', () => {
    expect(conditionLabel(null)).toEqual({ kind: 'used', label: 'Pre-owned', grade: null });
  });
  it('filters by kind', () => {
    expect(matchesCondition('sealed', 'new')).toBe(true);
    expect(matchesCondition('sealed', 'used')).toBe(false);
    expect(matchesCondition('grade_a', 'used')).toBe(true);
    expect(matchesCondition(null, 'used')).toBe(true);
    expect(matchesCondition('grade_a', 'any')).toBe(true);
    expect(matchesCondition('grade_a', undefined)).toBe(true);
  });
  it('parses the filter safely', () => {
    expect(parseConditionFilter('new')).toBe('new');
    expect(parseConditionFilter('used')).toBe('used');
    expect(parseConditionFilter('x')).toBe('any');
    expect(parseConditionFilter(undefined)).toBe('any');
  });
});
