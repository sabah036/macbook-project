import { describe, expect, it } from 'vitest';
import {
  buildListingDescription,
  buildListingTitle,
} from '@/lib/listings/template-builder';

describe('listing template builder', () => {
  it('builds deterministic title from specs only', () => {
    const title = buildListingTitle({
      model_family: 'MacBook Pro',
      display_in: 14.2,
      chip: 'M4',
      ram_gb: 16,
      storage_gb: 512,
      release_label: 'Nov 2024',
    });
    expect(title).toBe('MacBook Pro 14-inch M4, 16 GB, 512 GB, Nov 2024');
  });

  it('labels 13.6-inch and 15.3-inch Airs by their marketing size', () => {
    expect(
      buildListingTitle({ model_family: 'MacBook Air', display_in: 13.6, chip: 'M2' }),
    ).toBe('MacBook Air 13-inch M2');
    expect(
      buildListingTitle({ model_family: 'MacBook Air', display_in: 15.3, chip: 'M3' }),
    ).toBe('MacBook Air 15-inch M3');
    expect(
      buildListingTitle({ model_family: 'MacBook Pro', display_in: 16.2, chip: 'M4 Pro' }),
    ).toBe('MacBook Pro 16-inch M4 Pro');
  });

  it('includes failed functional checks in listing description', () => {
    const desc = buildListingDescription({
      model_family: 'MacBook Air',
      display_in: 13.6,
      chip: 'M2',
      ram_gb: 8,
      storage_gb: 256,
      condition_grade: 'grade_a',
      cycle_count: 42,
      max_capacity_pct: 96,
      charger_w: 30,
      unit_checks: {
        unit_id: 'u1',
        activation_lock_off: true,
        mdm_free: true,
        firmware_password_off: true,
        functional_results: [
          {
            item: 'speakers',
            label: 'Speakers (no crackle)',
            status: 'fail',
            note: 'Slight rattle at 100% volume',
          },
        ],
      },
    });

    expect(desc).toContain('Inspection Notes:');
    expect(desc).toContain('Speakers (no crackle): Slight rattle at 100% volume');
  });
});
