import { CONDITION_GRADES } from '@/lib/catalogue/mac-models';
import type { UnitRecord } from '@/types/inventory';

/**
 * Apple markets sizes by a rounded-down label (13.6" Air is "13-inch",
 * 15.3" is "15-inch", 14.2" Pro is "14-inch", 16.2" is "16-inch").
 */
export function marketingDisplaySize(displayIn: number): number {
  return Math.floor(displayIn);
}

export function formatStorageLabel(storageGb: number | null | undefined): string {
  if (!storageGb) return '';
  if (storageGb >= 1024) {
    const tb = storageGb / 1024;
    return `${Number.isInteger(tb) ? tb : tb.toFixed(1)} TB`;
  }
  return `${storageGb} GB`;
}

/**
 * Build deterministic listing title from template (FR-12).
 * Never reads previous owner's Name row.
 */
export function buildListingTitle(unit: Partial<UnitRecord>): string {
  const family = unit.model_family || 'MacBook';
  const size = unit.display_in ? `${marketingDisplaySize(unit.display_in)}-inch` : '';
  const chip = unit.chip || '';
  const head = [family, size, chip].filter(Boolean).join(' ');

  const specs = [
    unit.ram_gb ? `${unit.ram_gb} GB` : '',
    unit.storage_gb ? formatStorageLabel(unit.storage_gb) : '',
    unit.release_label || '',
  ].filter(Boolean);

  const title = specs.length > 0 ? `${head}, ${specs.join(', ')}` : head;
  return unit.condition_grade === 'sealed' ? `${title} (Brand New, Sealed)` : title;
}

export function buildConfigKey(unit: Partial<UnitRecord>): string {
  return [
    unit.model_family ?? 'macbook',
    unit.display_in ?? '0',
    unit.chip ?? 'unknown',
    unit.ram_gb ?? '0',
    unit.storage_gb ?? '0',
    // Sealed stock is sold separately from used units of the same spec
    ...(unit.condition_grade === 'sealed' ? ['sealed', unit.colour ?? ''] : []),
  ]
    .join('-')
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-');
}

export function buildListingDescription(unit: Partial<UnitRecord>): string {
  const lines: string[] = [];
  lines.push(buildListingTitle(unit));

  const gradeInfo = CONDITION_GRADES.find((g) => g.value === unit.condition_grade);
  if (unit.condition_grade === 'sealed') {
    lines.push('Condition: Brand new, sealed in the original box');
  } else if (gradeInfo) {
    lines.push(`Condition: ${gradeInfo.label} (${gradeInfo.summary})`);
  }

  const specParts: string[] = [];
  if (unit.colour) specParts.push(`Colour: ${unit.colour}`);
  if (unit.keyboard_layout) specParts.push(`Keyboard: ${unit.keyboard_layout.toUpperCase()}`);
  if (unit.cpu_cores && unit.gpu_cores) {
    specParts.push(`Cores: ${unit.cpu_cores}-core CPU / ${unit.gpu_cores}-core GPU`);
  }
  if (specParts.length > 0) lines.push(specParts.join(' | '));

  if (unit.cycle_count !== null && unit.cycle_count !== undefined) {
    const cap = unit.max_capacity_pct ? `, ${unit.max_capacity_pct}% Max Capacity` : '';
    lines.push(`Battery: ${unit.cycle_count} cycles${cap}`);
  }

  if (unit.charger_w && unit.charger_w > 0) {
    lines.push(`Charger: ${unit.charger_w}W included`);
  } else if (unit.charger_w === 0) {
    lines.push('Charger: Not included');
  }

  if (unit.accessories && unit.accessories.length > 0) {
    lines.push(`Accessories: ${unit.accessories.join(', ')}`);
  }

  const failedChecks = (unit.unit_checks?.functional_results ?? []).filter(
    (r) => r.status === 'fail',
  );
  if (failedChecks.length > 0) {
    lines.push('');
    lines.push('Inspection Notes:');
    for (const fail of failedChecks) {
      lines.push(`- ${fail.label}: ${fail.note || 'Issue noted'}`);
    }
  }

  if (unit.notes?.trim()) {
    lines.push('');
    lines.push(unit.notes.trim());
  }

  return lines.join('\n');
}
