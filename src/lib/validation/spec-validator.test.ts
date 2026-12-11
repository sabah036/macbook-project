import { describe, expect, it } from 'vitest';
import {
  matchCatalogueModel,
  normalizeChipName,
  roundToAdvertisedStorageGb,
  validateExtractedSpecs,
  validateMacSerial,
} from '@/lib/validation/spec-validator';

describe('roundToAdvertisedStorageGb', () => {
  it('rounds formatted macOS capacities to advertised sizes', () => {
    expect(roundToAdvertisedStorageGb('245.11 GB')).toBe(256);
    expect(roundToAdvertisedStorageGb('494.38 GB')).toBe(512);
    expect(roundToAdvertisedStorageGb('994.66 GB')).toBe(1024);
    expect(roundToAdvertisedStorageGb('1 TB')).toBe(1024);
    expect(roundToAdvertisedStorageGb('1.99 TB')).toBe(2048);
    expect(roundToAdvertisedStorageGb(500)).toBe(512);
    expect(roundToAdvertisedStorageGb('invalid')).toBeNull();
  });
});

describe('validateMacSerial', () => {
  it('accepts 10-char and 12-char serials and flags confusable chars', () => {
    const clean = validateMacSerial('H2W9K7Q4M8');
    expect(clean.valid).toBe(true);
    expect(clean.hasConfusableChars).toBe(false);

    const confusable = validateMacSerial('C02ZK1MDMD6R');
    expect(confusable.valid).toBe(true);
    expect(confusable.hasConfusableChars).toBe(true);
  });

  it('rejects battery serial if copied as Mac serial', () => {
    const res = validateMacSerial('F8Y1234567890', 'F8Y1234567890');
    expect(res.valid).toBe(false);
    expect(res.matchesBatterySerial).toBe(true);
    expect(res.normalized).toBeNull();
  });
});

describe('normalizeChipName', () => {
  it('strips the Apple prefix shown on the About This Mac screen', () => {
    expect(normalizeChipName('Apple M2')).toBe('M2');
    expect(normalizeChipName('  apple  M3 Pro ')).toBe('M3 Pro');
    expect(normalizeChipName('Intel Core i5')).toBe('Intel Core i5');
    expect(normalizeChipName('')).toBeNull();
  });
});

describe('validateExtractedSpecs', () => {
  it('validates clean M4 14-inch extraction and ignores previous owner device_name', () => {
    const res = validateExtractedSpecs({
      model_family: 'MacBook Pro',
      display_in: 14.2,
      release_label: 'Nov 2024',
      chip: 'M4',
      ram_gb: 16,
      storage_raw_text: '494.38 GB',
      serial_number: 'K9X4M2P7L3',
      device_name: "Aiman's M4 Pro Max",
      macos_version: 'macOS Sequoia 15',
      warranty_status: 'active',
      cycle_count: 14,
      battery_condition: 'normal',
      max_capacity_pct: 100,
      charger_w: 70,
      confidence: {
        model_family: 0.99,
        display_in: 0.98,
        release_label: 0.95,
        chip: 0.99,
        ram_gb: 0.99,
        storage_gb: 0.97,
        serial_number: 0.98,
        macos_version: 0.96,
        cycle_count: 0.95,
        battery_condition: 0.95,
        max_capacity_pct: 0.95,
        charger_w: 0.92,
      },
    });

    expect(res.storage_gb).toBe(512);
    expect(res.chip).toBe('M4');
    expect(res.flagged_fields).toEqual([]);
    expect(res.warnings).toContain('Ignored previous owner device Name row');
  });

  it('flags invalid RAM and low-confidence fields for dropdown fallback', () => {
    const res = validateExtractedSpecs({
      model_family: 'MacBook Pro',
      display_in: 14.2,
      release_label: 'Nov 2024',
      chip: 'M4',
      ram_gb: 8, // M4 14-inch starts at 16 GB in catalogue
      storage_raw_text: '494 GB',
      serial_number: 'K9X4M2P7L3',
      cycle_count: 12,
      battery_condition: 'normal',
      max_capacity_pct: 99,
      charger_w: null,
      macos_version: 'macOS Sequoia 15',
      confidence: {
        serial_number: 0.7, // Below 0.92 serial threshold
      },
    });

    expect(res.ram_gb).toBeNull();
    expect(res.flagged_fields).toContain('ram_gb');
    expect(res.flagged_fields).toContain('serial_number');
    expect(res.flagged_fields).toContain('charger_w');
  });
});

describe('matchCatalogueModel', () => {
  it('prefers chip and year over a rounded screen size', () => {
    // AI read "13-inch" (marketing size); M2 Air is 13.6", M1 Air is 13.3"
    expect(matchCatalogueModel('MacBook Air', 13, 'M2', '2022')?.id).toBe('mba-13-m2-2022');
    expect(matchCatalogueModel('MacBook Air', 13, 'M1', null)?.id).toBe('mba-13-m1-2020');
  });

  it('keeps the M2 chip and snaps the size to 13.6 in full validation', () => {
    const r = validateExtractedSpecs({
      model_family: 'MacBook Air',
      display_in: 13,
      release_label: '13-inch, M2, 2022',
      chip: 'Apple M2',
      ram_gb: 8,
    });
    expect(r.chip).toBe('M2');
    expect(r.display_in).toBe(13.6);
  });
});
