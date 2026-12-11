import type { ConditionGrade, FunctionalCheckResult } from '@/types/inventory';

export interface MacModelEntry {
  id: string;
  family: 'MacBook Air' | 'MacBook Pro';
  size_in: number;
  release_label: string;
  release_year: number;
  release_month: number;
  model_identifier: string;
  chips: string[];
  cpu_core_options: number[];
  gpu_core_options: number[];
  ram_options: number[];
  storage_options: number[];
  colours: string[];
  display_in: number;
  default_charger_w: number;
}

export const MAC_MODELS: MacModelEntry[] = [
  {
    id: 'mba-13-m1-2020',
    family: 'MacBook Air',
    size_in: 13.3,
    release_label: 'M1, 2020',
    release_year: 2020,
    release_month: 11,
    model_identifier: 'MacBookAir10,1',
    chips: ['M1'],
    cpu_core_options: [8],
    gpu_core_options: [7, 8],
    ram_options: [8, 16],
    storage_options: [256, 512, 1024, 2048],
    colours: ['Space Gray', 'Silver', 'Gold'],
    display_in: 13.3,
    default_charger_w: 30,
  },
  {
    id: 'mba-13-m2-2022',
    family: 'MacBook Air',
    size_in: 13.6,
    release_label: '2022',
    release_year: 2022,
    release_month: 7,
    model_identifier: 'Mac14,2',
    chips: ['M2'],
    cpu_core_options: [8],
    gpu_core_options: [8, 10],
    ram_options: [8, 16, 24],
    storage_options: [256, 512, 1024, 2048],
    colours: ['Midnight', 'Starlight', 'Space Gray', 'Silver'],
    display_in: 13.6,
    default_charger_w: 30,
  },
  {
    id: 'mba-15-m2-2023',
    family: 'MacBook Air',
    size_in: 15.3,
    release_label: '2023',
    release_year: 2023,
    release_month: 6,
    model_identifier: 'Mac14,15',
    chips: ['M2'],
    cpu_core_options: [8],
    gpu_core_options: [10],
    ram_options: [8, 16, 24],
    storage_options: [256, 512, 1024, 2048],
    colours: ['Midnight', 'Starlight', 'Space Gray', 'Silver'],
    display_in: 15.3,
    default_charger_w: 35,
  },
  {
    id: 'mba-13-m3-2024',
    family: 'MacBook Air',
    size_in: 13.6,
    release_label: '2024',
    release_year: 2024,
    release_month: 3,
    model_identifier: 'Mac15,12',
    chips: ['M3'],
    cpu_core_options: [8],
    gpu_core_options: [8, 10],
    ram_options: [8, 16, 24],
    storage_options: [256, 512, 1024, 2048],
    colours: ['Midnight', 'Starlight', 'Space Gray', 'Silver'],
    display_in: 13.6,
    default_charger_w: 30,
  },
  {
    id: 'mba-15-m3-2024',
    family: 'MacBook Air',
    size_in: 15.3,
    release_label: '2024',
    release_year: 2024,
    release_month: 3,
    model_identifier: 'Mac15,13',
    chips: ['M3'],
    cpu_core_options: [8],
    gpu_core_options: [10],
    ram_options: [8, 16, 24],
    storage_options: [256, 512, 1024, 2048],
    colours: ['Midnight', 'Starlight', 'Space Gray', 'Silver'],
    display_in: 15.3,
    default_charger_w: 35,
  },
  {
    id: 'mbp-13-m1-2020',
    family: 'MacBook Pro',
    size_in: 13.3,
    release_label: 'M1, 2020',
    release_year: 2020,
    release_month: 11,
    model_identifier: 'MacBookPro17,1',
    chips: ['M1'],
    cpu_core_options: [8],
    gpu_core_options: [8],
    ram_options: [8, 16],
    storage_options: [256, 512, 1024, 2048],
    colours: ['Space Gray', 'Silver'],
    display_in: 13.3,
    default_charger_w: 61,
  },
  {
    id: 'mbp-13-m2-2022',
    family: 'MacBook Pro',
    size_in: 13.3,
    release_label: '2022',
    release_year: 2022,
    release_month: 6,
    model_identifier: 'Mac14,7',
    chips: ['M2'],
    cpu_core_options: [8],
    gpu_core_options: [10],
    ram_options: [8, 16, 24],
    storage_options: [256, 512, 1024, 2048],
    colours: ['Space Gray', 'Silver'],
    display_in: 13.3,
    default_charger_w: 67,
  },
  {
    id: 'mbp-14-m1-2021',
    family: 'MacBook Pro',
    size_in: 14.2,
    release_label: '2021',
    release_year: 2021,
    release_month: 10,
    model_identifier: 'MacBookPro18,3',
    chips: ['M1 Pro', 'M1 Max'],
    cpu_core_options: [8, 10],
    gpu_core_options: [14, 16, 24, 32],
    ram_options: [16, 32, 64],
    storage_options: [512, 1024, 2048, 4096, 8192],
    colours: ['Space Gray', 'Silver'],
    display_in: 14.2,
    default_charger_w: 67,
  },
  {
    id: 'mbp-16-m1-2021',
    family: 'MacBook Pro',
    size_in: 16.2,
    release_label: '2021',
    release_year: 2021,
    release_month: 10,
    model_identifier: 'MacBookPro18,1',
    chips: ['M1 Pro', 'M1 Max'],
    cpu_core_options: [10],
    gpu_core_options: [16, 24, 32],
    ram_options: [16, 32, 64],
    storage_options: [512, 1024, 2048, 4096, 8192],
    colours: ['Space Gray', 'Silver'],
    display_in: 16.2,
    default_charger_w: 140,
  },
  {
    id: 'mbp-14-m2-2023',
    family: 'MacBook Pro',
    size_in: 14.2,
    release_label: '2023',
    release_year: 2023,
    release_month: 1,
    model_identifier: 'Mac14,9',
    chips: ['M2 Pro', 'M2 Max'],
    cpu_core_options: [10, 12],
    gpu_core_options: [16, 19, 30, 38],
    ram_options: [16, 32, 64, 96],
    storage_options: [512, 1024, 2048, 4096, 8192],
    colours: ['Space Gray', 'Silver'],
    display_in: 14.2,
    default_charger_w: 67,
  },
  {
    id: 'mbp-16-m2-2023',
    family: 'MacBook Pro',
    size_in: 16.2,
    release_label: '2023',
    release_year: 2023,
    release_month: 1,
    model_identifier: 'Mac14,10',
    chips: ['M2 Pro', 'M2 Max'],
    cpu_core_options: [12],
    gpu_core_options: [19, 30, 38],
    ram_options: [16, 32, 64, 96],
    storage_options: [512, 1024, 2048, 4096, 8192],
    colours: ['Space Gray', 'Silver'],
    display_in: 16.2,
    default_charger_w: 140,
  },
  {
    id: 'mbp-14-m3-2023',
    family: 'MacBook Pro',
    size_in: 14.2,
    release_label: 'Nov 2023',
    release_year: 2023,
    release_month: 11,
    model_identifier: 'Mac15,3',
    chips: ['M3', 'M3 Pro', 'M3 Max'],
    cpu_core_options: [8, 11, 12, 14, 16],
    gpu_core_options: [10, 14, 18, 30, 40],
    ram_options: [8, 16, 18, 24, 36, 48, 64, 96, 128],
    storage_options: [512, 1024, 2048, 4096, 8192],
    colours: ['Space Gray', 'Space Black', 'Silver'],
    display_in: 14.2,
    default_charger_w: 70,
  },
  {
    id: 'mbp-16-m3-2023',
    family: 'MacBook Pro',
    size_in: 16.2,
    release_label: 'Nov 2023',
    release_year: 2023,
    release_month: 11,
    model_identifier: 'Mac15,7',
    chips: ['M3 Pro', 'M3 Max'],
    cpu_core_options: [12, 14, 16],
    gpu_core_options: [18, 30, 40],
    ram_options: [18, 36, 48, 64, 96, 128],
    storage_options: [512, 1024, 2048, 4096, 8192],
    colours: ['Space Black', 'Silver'],
    display_in: 16.2,
    default_charger_w: 140,
  },
  {
    id: 'mbp-14-m4-2024',
    family: 'MacBook Pro',
    size_in: 14.2,
    release_label: 'Nov 2024',
    release_year: 2024,
    release_month: 11,
    model_identifier: 'Mac16,1',
    chips: ['M4', 'M4 Pro', 'M4 Max'],
    cpu_core_options: [10, 12, 14, 16],
    gpu_core_options: [10, 16, 20, 32, 40],
    ram_options: [16, 24, 32, 36, 48, 64, 128],
    storage_options: [512, 1024, 2048, 4096, 8192],
    colours: ['Space Black', 'Silver'],
    display_in: 14.2,
    default_charger_w: 70,
  },
  {
    id: 'mbp-16-m4-2024',
    family: 'MacBook Pro',
    size_in: 16.2,
    release_label: 'Nov 2024',
    release_year: 2024,
    release_month: 11,
    model_identifier: 'Mac16,5',
    chips: ['M4 Pro', 'M4 Max'],
    cpu_core_options: [14, 16],
    gpu_core_options: [20, 32, 40],
    ram_options: [24, 36, 48, 64, 128],
    storage_options: [512, 1024, 2048, 4096, 8192],
    colours: ['Space Black', 'Silver'],
    display_in: 16.2,
    default_charger_w: 140,
  },
  {
    id: 'mbp-13-intel-2020',
    family: 'MacBook Pro',
    size_in: 13.3,
    release_label: '2020',
    release_year: 2020,
    release_month: 5,
    model_identifier: 'MacBookPro16,2',
    chips: ['Intel i5', 'Intel i7'],
    cpu_core_options: [4],
    gpu_core_options: [0],
    ram_options: [8, 16, 32],
    storage_options: [256, 512, 1024, 2048, 4096],
    colours: ['Space Gray', 'Silver'],
    display_in: 13.3,
    default_charger_w: 61,
  },
  {
    id: 'mbp-16-intel-2019',
    family: 'MacBook Pro',
    size_in: 16.0,
    release_label: '2019',
    release_year: 2019,
    release_month: 11,
    model_identifier: 'MacBookPro16,1',
    chips: ['Intel i7', 'Intel i9'],
    cpu_core_options: [6, 8],
    gpu_core_options: [0],
    ram_options: [16, 32, 64],
    storage_options: [512, 1024, 2048, 4096, 8192],
    colours: ['Space Gray', 'Silver'],
    display_in: 16.0,
    default_charger_w: 96,
  },
  {
    id: 'mba-13-intel-2020',
    family: 'MacBook Air',
    size_in: 13.3,
    release_label: '2020',
    release_year: 2020,
    release_month: 3,
    model_identifier: 'MacBookAir9,1',
    chips: ['Intel i3', 'Intel i5', 'Intel i7'],
    cpu_core_options: [2, 4],
    gpu_core_options: [0],
    ram_options: [8, 16],
    storage_options: [256, 512, 1024, 2048],
    colours: ['Space Gray', 'Silver', 'Gold'],
    display_in: 13.3,
    default_charger_w: 30,
  },
  // Added 2026-12 from Apple Tech Specs (model identifiers not published there)
  {
    id: 'mba-13-m4-2025',
    family: 'MacBook Air',
    size_in: 13.6,
    release_label: '2025',
    release_year: 2025,
    release_month: 3,
    model_identifier: '',
    chips: ['M4'],
    cpu_core_options: [10],
    gpu_core_options: [8,  10],
    ram_options: [16,  24,  32],
    storage_options: [256,  512,  1024,  2048],
    colours: ['Sky Blue',  'Midnight',  'Starlight',  'Silver'],
    display_in: 13.6,
    default_charger_w: 30,
  },
  {
    id: 'mba-15-m4-2025',
    family: 'MacBook Air',
    size_in: 15.3,
    release_label: '2025',
    release_year: 2025,
    release_month: 3,
    model_identifier: '',
    chips: ['M4'],
    cpu_core_options: [10],
    gpu_core_options: [10],
    ram_options: [16,  24,  32],
    storage_options: [256,  512,  1024,  2048],
    colours: ['Sky Blue',  'Midnight',  'Starlight',  'Silver'],
    display_in: 15.3,
    default_charger_w: 35,
  },
  {
    id: 'mbp-14-m5-2025',
    family: 'MacBook Pro',
    size_in: 14.2,
    release_label: 'M5,  2025',
    release_year: 2025,
    release_month: 10,
    model_identifier: '',
    chips: ['M5'],
    cpu_core_options: [10],
    gpu_core_options: [10],
    ram_options: [16,  24,  32],
    storage_options: [512,  1024,  2048,  4096],
    colours: ['Space Black',  'Silver'],
    display_in: 14.2,
    default_charger_w: 70,
  },
  {
    id: 'mba-13-m5-2026',
    family: 'MacBook Air',
    size_in: 13.6,
    release_label: '2026',
    release_year: 2026,
    release_month: 3,
    model_identifier: '',
    chips: ['M5'],
    cpu_core_options: [10],
    gpu_core_options: [8,  10],
    ram_options: [16,  24,  32],
    storage_options: [512,  1024,  2048,  4096],
    colours: ['Sky Blue',  'Midnight',  'Starlight',  'Silver'],
    display_in: 13.6,
    default_charger_w: 40,
  },
  {
    id: 'mba-15-m5-2026',
    family: 'MacBook Air',
    size_in: 15.3,
    release_label: '2026',
    release_year: 2026,
    release_month: 3,
    model_identifier: '',
    chips: ['M5'],
    cpu_core_options: [10],
    gpu_core_options: [10],
    ram_options: [16,  24,  32],
    storage_options: [512,  1024,  2048,  4096],
    colours: ['Sky Blue',  'Midnight',  'Starlight',  'Silver'],
    display_in: 15.3,
    default_charger_w: 40,
  },
  {
    id: 'mbp-14-m5pro-2026',
    family: 'MacBook Pro',
    size_in: 14.2,
    release_label: '2026',
    release_year: 2026,
    release_month: 3,
    model_identifier: '',
    chips: ['M5 Pro',  'M5 Max'],
    cpu_core_options: [15,  18],
    gpu_core_options: [16,  20,  32,  40],
    ram_options: [24,  36,  48,  64,  128],
    storage_options: [1024,  2048,  4096,  8192],
    colours: ['Space Black',  'Silver'],
    display_in: 14.2,
    default_charger_w: 70,
  },
  {
    id: 'mbp-16-m5pro-2026',
    family: 'MacBook Pro',
    size_in: 16.2,
    release_label: '2026',
    release_year: 2026,
    release_month: 3,
    model_identifier: '',
    chips: ['M5 Pro',  'M5 Max'],
    cpu_core_options: [18],
    gpu_core_options: [20,  32,  40],
    ram_options: [24,  36,  48,  64,  128],
    storage_options: [1024,  2048,  4096,  8192],
    colours: ['Space Black',  'Silver'],
    display_in: 16.2,
    default_charger_w: 140,
  },
  {
    id: 'mbp-14-m5pro-xdr-2026',
    family: 'MacBook Pro',
    size_in: 14.2,
    release_label: 'PROLED XDR,  2026',
    release_year: 2026,
    release_month: 1,
    model_identifier: '',
    chips: ['M5 Pro',  'M5 Max'],
    cpu_core_options: [15,  18],
    gpu_core_options: [16,  20,  32,  40],
    ram_options: [24,  36,  48,  64,  128],
    storage_options: [1024,  2048,  4096,  8192,  16384],
    colours: ['Space Black',  'Silver'],
    display_in: 14.2,
    default_charger_w: 70,
  },
  {
    id: 'mbp-16-m5pro-xdr-2026',
    family: 'MacBook Pro',
    size_in: 16.2,
    release_label: 'PROLED XDR,  2026',
    release_year: 2026,
    release_month: 1,
    model_identifier: '',
    chips: ['M5 Pro',  'M5 Max'],
    cpu_core_options: [18],
    gpu_core_options: [20,  32,  40],
    ram_options: [24,  36,  48,  64,  128],
    storage_options: [1024,  2048,  4096,  8192,  16384],
    colours: ['Space Black',  'Silver'],
    display_in: 16.2,
    default_charger_w: 140,
  },
  {
    id: 'mbp-14-m6-2026',
    family: 'MacBook Pro',
    size_in: 14.2,
    release_label: 'M6,  2026',
    release_year: 2026,
    release_month: 1,
    model_identifier: '',
    chips: ['M6'],
    cpu_core_options: [12],
    gpu_core_options: [12],
    ram_options: [16,  24,  32],
    storage_options: [1024,  2048,  4096],
    colours: ['Space Black',  'Silver'],
    display_in: 14.2,
    default_charger_w: 70,
  },
];

export const MACOS_VERSIONS = [
  'macOS Sequoia 15',
  'macOS Sonoma 14',
  'macOS Ventura 13',
  'macOS Monterey 12',
  'macOS Big Sur 11',
  'macOS Catalina 10.15',
];

export const CHARGER_WATTAGES = [0, 30, 35, 61, 67, 70, 87, 96, 140];

export const CONDITION_GRADES: { value: ConditionGrade; label: string; summary: string }[] = [
  { value: 'mint', label: 'Mint', summary: 'Open box / Like new, no visible marks' },
  { value: 'grade_a', label: 'Grade A', summary: 'Excellent, minimal signs of use' },
  { value: 'grade_b', label: 'Grade B', summary: 'Good, minor scratches or wear' },
  { value: 'grade_c', label: 'Grade C', summary: 'Fair, visible dents or heavy wear' },
];

export const ACCESSORIES_OPTIONS = [
  { value: 'charger', label: 'Original Charger' },
  { value: 'cable', label: 'USB-C / MagSafe Cable' },
  { value: 'box', label: 'Original Box' },
];

export const FUNCTIONAL_CHECKLIST_ITEMS: { item: string; label: string }[] = [
  { item: 'display', label: 'Display (no dead pixels / spots)' },
  { item: 'keyboard', label: 'Keyboard (all keys responsive)' },
  { item: 'trackpad', label: 'Trackpad & Force Touch' },
  { item: 'speakers', label: 'Speakers (no crackle)' },
  { item: 'microphones', label: 'Microphones' },
  { item: 'camera', label: 'FaceTime Camera' },
  { item: 'ports', label: 'USB-C / MagSafe / Audio Ports' },
  { item: 'wifi_bt', label: 'Wi-Fi & Bluetooth' },
  { item: 'charging', label: 'Charging & Battery Hold' },
  { item: 'touch_id', label: 'Touch ID' },
];

export function defaultFunctionalResults(): FunctionalCheckResult[] {
  return FUNCTIONAL_CHECKLIST_ITEMS.map((i) => ({
    item: i.item,
    label: i.label,
    status: 'pass',
    note: '',
  }));
}

export interface PartialMacFilter {
  model_id?: string | null;
  model_family?: string | null;
  display_in?: number | null;
  chip?: string | null;
}

export interface FilteredCatalogueOptions {
  matchedModels: MacModelEntry[];
  families: string[];
  displaySizes: number[];
  releases: string[];
  chips: string[];
  cpuCores: number[];
  gpuCores: number[];
  ramOptions: number[];
  storageOptions: number[];
  colours: string[];
  chargerOptions: number[];
}

function uniqueSortedNumbers(vals: number[]): number[] {
  return Array.from(new Set(vals)).sort((a, b) => a - b);
}

function uniqueStrings(vals: string[]): string[] {
  return Array.from(new Set(vals));
}

/**
 * Filters dropdown options dynamically from the Mac model catalogue based on
 * whatever specs have already been detected or selected (FR-6).
 */
export function getDropdownOptions(partial: PartialMacFilter): FilteredCatalogueOptions {
  let matched = MAC_MODELS;

  if (partial.model_id) {
    const exact = MAC_MODELS.filter((m) => m.id === partial.model_id);
    if (exact.length > 0) matched = exact;
  } else {
    if (partial.model_family) {
      const byFamily = matched.filter(
        (m) => m.family.toLowerCase() === partial.model_family!.toLowerCase(),
      );
      if (byFamily.length > 0) matched = byFamily;
    }
    if (partial.display_in) {
      const bySize = matched.filter(
        (m) => Math.abs(m.display_in - partial.display_in!) < 0.4,
      );
      if (bySize.length > 0) matched = bySize;
    }
    if (partial.chip) {
      const byChip = matched.filter((m) =>
        m.chips.some((c) => c.toLowerCase() === partial.chip!.toLowerCase()),
      );
      if (byChip.length > 0) matched = byChip;
    }
  }

  return {
    matchedModels: matched,
    families: uniqueStrings(matched.map((m) => m.family)),
    displaySizes: uniqueSortedNumbers(matched.map((m) => m.display_in)),
    releases: uniqueStrings(matched.map((m) => m.release_label)),
    chips: uniqueStrings(matched.flatMap((m) => m.chips)),
    cpuCores: uniqueSortedNumbers(matched.flatMap((m) => m.cpu_core_options)),
    gpuCores: uniqueSortedNumbers(matched.flatMap((m) => m.gpu_core_options)),
    ramOptions: uniqueSortedNumbers(matched.flatMap((m) => m.ram_options)),
    storageOptions: uniqueSortedNumbers(matched.flatMap((m) => m.storage_options)),
    colours: uniqueStrings(matched.flatMap((m) => m.colours)),
    chargerOptions: CHARGER_WATTAGES,
  };
}
