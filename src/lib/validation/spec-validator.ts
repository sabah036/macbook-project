import { MAC_MODELS, type MacModelEntry } from '@/lib/catalogue/mac-models';
import type {
  BatteryCondition,
  ExtractedRawSpecs,
  WarrantyStatus,
} from '@/types/inventory';

export const CONFIDENCE_THRESHOLD = 0.85;
export const SERIAL_CONFIDENCE_THRESHOLD = 0.92;

export interface ValidatedSpecsResult {
  model_id: string | null;
  model_family: string | null;
  display_in: number | null;
  release_label: string | null;
  chip: string | null;
  ram_gb: number | null;
  storage_gb: number | null;
  serial_number: string | null;
  macos_version: string | null;
  warranty_status: WarrantyStatus;
  cycle_count: number | null;
  battery_condition: BatteryCondition | null;
  max_capacity_pct: number | null;
  charger_w: number | null;
  flagged_fields: string[];
  warnings: string[];
  serial_confusable_chars: boolean;
}

/**
 * Round formatted macOS storage (e.g. 245 GB -> 256, 494 GB -> 512, 994 GB -> 1024, 1.99 TB -> 2048).
 */
export function roundToAdvertisedStorageGb(
  rawTextOrGb: string | number | null | undefined,
): number | null {
  if (rawTextOrGb === null || rawTextOrGb === undefined) return null;

  let gb: number | null = null;
  if (typeof rawTextOrGb === 'number') {
    gb = rawTextOrGb;
  } else {
    const text = rawTextOrGb.trim().toUpperCase();
    const tbMatch = text.match(/(\d+(?:\.\d+)?)\s*TB/);
    const gbMatch = text.match(/(\d+(?:\.\d+)?)\s*GB/);
    if (tbMatch) {
      gb = parseFloat(tbMatch[1]) * 1000;
    } else if (gbMatch) {
      gb = parseFloat(gbMatch[1]);
    } else if (/^\d+(?:\.\d+)?$/.test(text)) {
      gb = parseFloat(text);
    }
  }

  if (gb === null || Number.isNaN(gb) || gb <= 0) return null;

  const tiers: { min: number; max: number; advertised: number }[] = [
    { min: 100, max: 140, advertised: 128 },
    { min: 200, max: 280, advertised: 256 },
    { min: 440, max: 540, advertised: 512 },
    { min: 900, max: 1100, advertised: 1024 },
    { min: 1800, max: 2200, advertised: 2048 },
    { min: 3600, max: 4300, advertised: 4096 },
    { min: 7200, max: 8600, advertised: 8192 },
  ];

  for (const tier of tiers) {
    if (gb >= tier.min && gb <= tier.max) {
      return tier.advertised;
    }
  }
  return null;
}

/**
 * Validate Apple MacBook serial format:
 * - Modern randomized (2021+): 10 alphanumeric characters
 * - Legacy (pre-2021): 12 alphanumeric characters
 */
export function validateMacSerial(
  serial: string | null | undefined,
  batterySerial?: string | null,
): {
  normalized: string | null;
  valid: boolean;
  hasConfusableChars: boolean;
  matchesBatterySerial: boolean;
} {
  if (!serial) {
    return {
      normalized: null,
      valid: false,
      hasConfusableChars: false,
      matchesBatterySerial: false,
    };
  }

  const cleaned = serial.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  const cleanedBattery = batterySerial
    ? batterySerial.trim().toUpperCase().replace(/[^A-Z0-9]/g, '')
    : null;

  if (cleanedBattery && cleaned === cleanedBattery) {
    return {
      normalized: null,
      valid: false,
      hasConfusableChars: false,
      matchesBatterySerial: true,
    };
  }

  const valid = /^[A-Z0-9]{10}$/.test(cleaned) || /^[A-Z0-9]{12}$/.test(cleaned);
  const hasConfusableChars = /[0O1I5S]/.test(cleaned);

  return {
    normalized: valid ? cleaned : null,
    valid,
    hasConfusableChars,
    matchesBatterySerial: false,
  };
}

export function matchCatalogueModel(
  family: string | null,
  displayIn: number | null,
  chip: string | null,
  releaseLabel: string | null,
): MacModelEntry | null {
  // Narrow by the strongest signals first: family, chip, then release year
  let candidates = MAC_MODELS;
  const narrow = (pred: (m: MacModelEntry) => boolean) => {
    const next = candidates.filter(pred);
    if (next.length > 0) candidates = next;
  };
  if (family) narrow((m) => m.family.toLowerCase() === family.toLowerCase());
  if (chip) narrow((m) => m.chips.some((mc) => mc.toLowerCase() === chip.toLowerCase()));
  if (releaseLabel) narrow((m) => releaseLabel.toLowerCase().includes(String(m.release_year)));

  // Screen size last, nearest wins: the AI may read the marketing size ("13-inch")
  // instead of the exact one (13.6"), so an exact-ish match can't be required.
  if (displayIn) {
    const nearest = [...candidates].sort(
      (a, b) => Math.abs(a.display_in - displayIn) - Math.abs(b.display_in - displayIn),
    )[0];
    if (nearest && Math.abs(nearest.display_in - displayIn) < 1) {
      candidates = candidates.filter((m) => m.display_in === nearest.display_in);
    }
  }
  return candidates[0] ?? null;
}

/**
 * Deterministic validation layer (FR-2, FR-3, FR-4, FR-6, FR-12).
 * Never trusts raw AI output blindly; clears invalid or low-confidence fields
 * and populates `flagged_fields` for highlighted dropdown / retake fallback.
 */
export function normalizeChipName(raw: string | null | undefined): string | null {
  const cleaned = raw?.replace(/^\s*apple\s+/i, '').replace(/\s+/g, ' ').trim();
  return cleaned || null;
}

export function validateExtractedSpecs(raw: ExtractedRawSpecs): ValidatedSpecsResult {
  const flagged = new Set<string>();
  const warnings: string[] = [];
  const conf = raw.confidence ?? {};

  const isConfident = (field: string, threshold = CONFIDENCE_THRESHOLD) => {
    const score = conf[field];
    return score === undefined || score >= threshold;
  };

  // Explicitly ignore device_name (previous owner) & startup_disk_name (FR-12)
  if (raw.device_name) {
    warnings.push('Ignored previous owner device Name row');
  }

  let modelFamily = raw.model_family?.trim() || null;
  if (!modelFamily || !isConfident('model_family')) {
    modelFamily = null;
    flagged.add('model_family');
  }

  let displayIn = raw.display_in ?? null;
  if (!displayIn || displayIn < 11 || displayIn > 17 || !isConfident('display_in')) {
    displayIn = null;
    flagged.add('display_in');
  }

  // macOS shows "Apple M2 Pro"; the catalogue stores "M2 Pro"
  let chip = normalizeChipName(raw.chip);
  if (!chip || !isConfident('chip')) {
    chip = null;
    flagged.add('chip');
  }

  let releaseLabel = raw.release_label?.trim() || null;
  if (!releaseLabel || !isConfident('release_label')) {
    releaseLabel = null;
    flagged.add('release_label');
  }

  // Storage rounding (FR-2)
  let storageGb = roundToAdvertisedStorageGb(raw.storage_raw_text ?? raw.storage_gb);
  if (!storageGb || !isConfident('storage_gb')) {
    storageGb = null;
    flagged.add('storage_gb');
  }

  // Serial validation (FR-4)
  const serialCheck = validateMacSerial(raw.serial_number, raw.battery_serial_number);
  let serialNumber = serialCheck.normalized;
  if (serialCheck.matchesBatterySerial) {
    warnings.push('Rejected battery serial number read in place of Mac serial');
    flagged.add('serial_number');
    serialNumber = null;
  } else if (!serialCheck.valid || !isConfident('serial_number', SERIAL_CONFIDENCE_THRESHOLD)) {
    flagged.add('serial_number');
    if (!serialCheck.valid) serialNumber = null;
  } else if (serialCheck.hasConfusableChars) {
    warnings.push('Serial contains confusable characters (0/O, 1/I, 5/S) — please verify');
  }

  // Match against Mac model catalogue for cross-field checks
  const matchedModel = matchCatalogueModel(modelFamily, displayIn, chip, releaseLabel);

  // Use the catalogue's exact screen size (13 -> 13.6) once the model is identified
  if (matchedModel && displayIn && Math.abs(matchedModel.display_in - displayIn) < 1) {
    displayIn = matchedModel.display_in;
  }

  // Cross-field: chip vs release year
  if (matchedModel && chip && !matchedModel.chips.includes(chip)) {
    warnings.push(`Chip ${chip} does not match ${matchedModel.family} ${matchedModel.release_label}`);
    chip = null;
    flagged.add('chip');
  }

  // Cross-field: RAM supported by chip/model
  let ramGb = raw.ram_gb ?? null;
  if (!ramGb || !isConfident('ram_gb')) {
    ramGb = null;
    flagged.add('ram_gb');
  } else if (matchedModel && !matchedModel.ram_options.includes(ramGb)) {
    warnings.push(`RAM ${ramGb} GB is not valid for ${matchedModel.family} (${matchedModel.release_label})`);
    ramGb = null;
    flagged.add('ram_gb');
  }

  // Battery metrics plausibility
  let cycleCount = raw.cycle_count ?? null;
  if (cycleCount === null || cycleCount < 0 || cycleCount > 3000 || !isConfident('cycle_count')) {
    cycleCount = null;
    flagged.add('cycle_count');
  }

  let maxCapacityPct = raw.max_capacity_pct ?? null;
  if (
    maxCapacityPct === null ||
    maxCapacityPct < 30 ||
    maxCapacityPct > 100 ||
    !isConfident('max_capacity_pct')
  ) {
    maxCapacityPct = null;
    flagged.add('max_capacity_pct');
  }

  let batteryCondition = raw.battery_condition ?? null;
  if (!batteryCondition || !isConfident('battery_condition')) {
    batteryCondition = null;
    flagged.add('battery_condition');
  }

  let chargerW = raw.charger_w ?? null;
  if (chargerW !== null && (chargerW < 0 || chargerW > 140)) {
    chargerW = null;
    flagged.add('charger_w');
  } else if (chargerW === null || !isConfident('charger_w')) {
    chargerW = null;
    flagged.add('charger_w');
  }

  let macosVersion = raw.macos_version?.trim() || null;
  if (!macosVersion || !isConfident('macos_version')) {
    macosVersion = null;
    flagged.add('macos_version');
  }

  const warrantyStatus: WarrantyStatus = raw.warranty_status ?? 'unknown';

  return {
    model_id: matchedModel?.id ?? null,
    model_family: modelFamily ?? matchedModel?.family ?? null,
    display_in: displayIn ?? matchedModel?.display_in ?? null,
    // Prefer the catalogue's label (AI often returns "M2, 2022" for "2022")
    release_label: matchedModel?.release_label ?? releaseLabel ?? null,
    chip,
    ram_gb: ramGb,
    storage_gb: storageGb,
    serial_number: serialNumber,
    macos_version: macosVersion,
    warranty_status: warrantyStatus,
    cycle_count: cycleCount,
    battery_condition: batteryCondition,
    max_capacity_pct: maxCapacityPct,
    charger_w: chargerW,
    flagged_fields: Array.from(flagged),
    warnings,
    serial_confusable_chars: serialCheck.hasConfusableChars,
  };
}
