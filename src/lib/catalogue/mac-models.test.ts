import { describe, expect, it } from 'vitest';
import { getDropdownOptions } from '@/lib/catalogue/mac-models';

describe('getDropdownOptions', () => {
  it('filters colours and RAM for M4 14-inch MacBook Pro', () => {
    const opts = getDropdownOptions({
      model_family: 'MacBook Pro',
      display_in: 14.2,
      chip: 'M4',
    });

    expect(opts.colours).toEqual(['Space Black', 'Silver']);
    expect(opts.ramOptions).not.toContain(8);
    expect(opts.ramOptions).toContain(16);
  });

  it('filters options for M1 MacBook Air', () => {
    const opts = getDropdownOptions({
      model_family: 'MacBook Air',
      chip: 'M1',
    });

    expect(opts.ramOptions).toEqual([8, 16]);
    expect(opts.colours).toContain('Gold');
  });
});
