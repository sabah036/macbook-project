/**
 * Brand-new (sealed) MacBooks from M3 onwards, with the exact configurations
 * Apple sells for each chip. Source: Apple Tech Specs pages (support.apple.com,
 * URLs below), read 2026-12-10. Product images are Apple's own, stored in
 * /public/catalogue and reused for every model with the same body and colour.
 */

export interface ChipVariant {
  id: string;
  chip: string;
  cpu: number;
  gpu: number;
  ram: number[];
  storage: number[];
  charger_w: number;
}

export interface NewMacProduct {
  id: string;
  /** mac_models.id this product belongs to */
  model_id: string;
  name: string;
  family: 'MacBook Air' | 'MacBook Pro';
  generation: 'M3' | 'M4' | 'M5' | 'M6';
  display_in: number;
  release_label: string;
  year: number;
  /** image body: which /public/catalogue/<body>-<colour>.jpg set to use */
  body: 'air13' | 'air15' | 'pro14' | 'pro16';
  colours: string[];
  variants: ChipVariant[];
  specs_url: string;
}

const TB = (n: number) => n * 1024;
const AIR_COLOURS_M4 = ['Sky Blue', 'Midnight', 'Starlight', 'Silver'];
const AIR_COLOURS_M3 = ['Midnight', 'Starlight', 'Space Gray', 'Silver'];
const PRO_COLOURS = ['Space Black', 'Silver'];

export const NEW_MACBOOKS: NewMacProduct[] = [
  // ── M6 ────────────────────────────────────────────────────────────────
  {
    id: 'mbp14-m6',
    model_id: 'mbp-14-m6-2026',
    name: 'MacBook Pro 14" M6',
    family: 'MacBook Pro',
    generation: 'M6',
    display_in: 14.2,
    release_label: 'M6, 2026',
    year: 2026,
    body: 'pro14',
    colours: PRO_COLOURS,
    variants: [
      { id: 'm6-12-12', chip: 'M6', cpu: 12, gpu: 12, ram: [16, 24, 32], storage: [TB(1), TB(2), TB(4)], charger_w: 70 },
    ],
    specs_url: 'https://support.apple.com/en-us/148300',
  },
  // ── M5 ────────────────────────────────────────────────────────────────
  {
    id: 'mbp14-m5pro-xdr',
    model_id: 'mbp-14-m5pro-xdr-2026',
    name: 'MacBook Pro 14" PROLED XDR, M5 Pro / M5 Max',
    family: 'MacBook Pro',
    generation: 'M5',
    display_in: 14.2,
    release_label: 'PROLED XDR, 2026',
    year: 2026,
    body: 'pro14',
    colours: PRO_COLOURS,
    variants: [
      { id: 'm5pro-15-16', chip: 'M5 Pro', cpu: 15, gpu: 16, ram: [24, 48], storage: [TB(1), TB(2), TB(4)], charger_w: 70 },
      { id: 'm5pro-18-20', chip: 'M5 Pro', cpu: 18, gpu: 20, ram: [24, 48, 64], storage: [TB(1), TB(2), TB(4)], charger_w: 96 },
      { id: 'm5max-18-32', chip: 'M5 Max', cpu: 18, gpu: 32, ram: [36], storage: [TB(2), TB(4), TB(8), TB(16)], charger_w: 96 },
      { id: 'm5max-18-40', chip: 'M5 Max', cpu: 18, gpu: 40, ram: [48, 64, 128], storage: [TB(2), TB(4), TB(8), TB(16)], charger_w: 96 },
    ],
    specs_url: 'https://support.apple.com/en-us/148301',
  },
  {
    id: 'mbp16-m5pro-xdr',
    model_id: 'mbp-16-m5pro-xdr-2026',
    name: 'MacBook Pro 16" PROLED XDR, M5 Pro / M5 Max',
    family: 'MacBook Pro',
    generation: 'M5',
    display_in: 16.2,
    release_label: 'PROLED XDR, 2026',
    year: 2026,
    body: 'pro16',
    colours: PRO_COLOURS,
    variants: [
      { id: 'm5pro-18-20', chip: 'M5 Pro', cpu: 18, gpu: 20, ram: [24, 48, 64], storage: [TB(1), TB(2), TB(4)], charger_w: 140 },
      { id: 'm5max-18-32', chip: 'M5 Max', cpu: 18, gpu: 32, ram: [36], storage: [TB(2), TB(4), TB(8), TB(16)], charger_w: 140 },
      { id: 'm5max-18-40', chip: 'M5 Max', cpu: 18, gpu: 40, ram: [48, 64, 128], storage: [TB(2), TB(4), TB(8), TB(16)], charger_w: 140 },
    ],
    specs_url: 'https://support.apple.com/en-us/148302',
  },
  {
    id: 'mbp14-m5pro',
    model_id: 'mbp-14-m5pro-2026',
    name: 'MacBook Pro 14" M5 Pro / M5 Max',
    family: 'MacBook Pro',
    generation: 'M5',
    display_in: 14.2,
    release_label: '2026',
    year: 2026,
    body: 'pro14',
    colours: PRO_COLOURS,
    variants: [
      { id: 'm5pro-15-16', chip: 'M5 Pro', cpu: 15, gpu: 16, ram: [24, 48], storage: [TB(1), TB(2), TB(4)], charger_w: 70 },
      { id: 'm5pro-18-20', chip: 'M5 Pro', cpu: 18, gpu: 20, ram: [24, 48, 64], storage: [TB(1), TB(2), TB(4)], charger_w: 96 },
      { id: 'm5max-18-32', chip: 'M5 Max', cpu: 18, gpu: 32, ram: [36], storage: [TB(2), TB(4), TB(8)], charger_w: 96 },
      { id: 'm5max-18-40', chip: 'M5 Max', cpu: 18, gpu: 40, ram: [48, 64, 128], storage: [TB(2), TB(4), TB(8)], charger_w: 96 },
    ],
    specs_url: 'https://support.apple.com/en-us/126318',
  },
  {
    id: 'mbp16-m5pro',
    model_id: 'mbp-16-m5pro-2026',
    name: 'MacBook Pro 16" M5 Pro / M5 Max',
    family: 'MacBook Pro',
    generation: 'M5',
    display_in: 16.2,
    release_label: '2026',
    year: 2026,
    body: 'pro16',
    colours: PRO_COLOURS,
    variants: [
      { id: 'm5pro-18-20', chip: 'M5 Pro', cpu: 18, gpu: 20, ram: [24, 48, 64], storage: [TB(1), TB(2), TB(4)], charger_w: 140 },
      { id: 'm5max-18-32', chip: 'M5 Max', cpu: 18, gpu: 32, ram: [36], storage: [TB(2), TB(4), TB(8)], charger_w: 140 },
      { id: 'm5max-18-40', chip: 'M5 Max', cpu: 18, gpu: 40, ram: [48, 64, 128], storage: [TB(2), TB(4), TB(8)], charger_w: 140 },
    ],
    specs_url: 'https://support.apple.com/en-us/126319',
  },
  {
    id: 'mba13-m5',
    model_id: 'mba-13-m5-2026',
    name: 'MacBook Air 13" M5',
    family: 'MacBook Air',
    generation: 'M5',
    display_in: 13.6,
    release_label: '2026',
    year: 2026,
    body: 'air13',
    colours: AIR_COLOURS_M4,
    variants: [
      { id: 'm5-10-8', chip: 'M5', cpu: 10, gpu: 8, ram: [16, 24, 32], storage: [512, TB(1), TB(2), TB(4)], charger_w: 40 },
      { id: 'm5-10-10', chip: 'M5', cpu: 10, gpu: 10, ram: [16, 24, 32], storage: [512, TB(1), TB(2), TB(4)], charger_w: 40 },
    ],
    specs_url: 'https://support.apple.com/en-us/126320',
  },
  {
    id: 'mba15-m5',
    model_id: 'mba-15-m5-2026',
    name: 'MacBook Air 15" M5',
    family: 'MacBook Air',
    generation: 'M5',
    display_in: 15.3,
    release_label: '2026',
    year: 2026,
    body: 'air15',
    colours: AIR_COLOURS_M4,
    variants: [
      { id: 'm5-10-10', chip: 'M5', cpu: 10, gpu: 10, ram: [16, 24, 32], storage: [512, TB(1), TB(2), TB(4)], charger_w: 40 },
    ],
    specs_url: 'https://support.apple.com/en-us/126321',
  },
  {
    id: 'mbp14-m5',
    model_id: 'mbp-14-m5-2025',
    name: 'MacBook Pro 14" M5',
    family: 'MacBook Pro',
    generation: 'M5',
    display_in: 14.2,
    release_label: 'M5, 2025',
    year: 2025,
    body: 'pro14',
    colours: PRO_COLOURS,
    variants: [
      { id: 'm5-10-10', chip: 'M5', cpu: 10, gpu: 10, ram: [16, 24, 32], storage: [512, TB(1), TB(2), TB(4)], charger_w: 70 },
    ],
    specs_url: 'https://support.apple.com/en-us/125405',
  },
  // ── M4 ────────────────────────────────────────────────────────────────
  {
    id: 'mba13-m4',
    model_id: 'mba-13-m4-2025',
    name: 'MacBook Air 13" M4',
    family: 'MacBook Air',
    generation: 'M4',
    display_in: 13.6,
    release_label: '2025',
    year: 2025,
    body: 'air13',
    colours: AIR_COLOURS_M4,
    variants: [
      { id: 'm4-10-8', chip: 'M4', cpu: 10, gpu: 8, ram: [16, 24, 32], storage: [256, 512, TB(1), TB(2)], charger_w: 30 },
      { id: 'm4-10-10', chip: 'M4', cpu: 10, gpu: 10, ram: [16, 24, 32], storage: [256, 512, TB(1), TB(2)], charger_w: 35 },
    ],
    specs_url: 'https://support.apple.com/en-us/122209',
  },
  {
    id: 'mba15-m4',
    model_id: 'mba-15-m4-2025',
    name: 'MacBook Air 15" M4',
    family: 'MacBook Air',
    generation: 'M4',
    display_in: 15.3,
    release_label: '2025',
    year: 2025,
    body: 'air15',
    colours: AIR_COLOURS_M4,
    variants: [
      { id: 'm4-10-10', chip: 'M4', cpu: 10, gpu: 10, ram: [16, 24, 32], storage: [256, 512, TB(1), TB(2)], charger_w: 35 },
    ],
    specs_url: 'https://support.apple.com/en-us/122210',
  },
  {
    id: 'mbp14-m4pro',
    model_id: 'mbp-14-m4-2024',
    name: 'MacBook Pro 14" M4 Pro / M4 Max',
    family: 'MacBook Pro',
    generation: 'M4',
    display_in: 14.2,
    release_label: 'Nov 2024',
    year: 2024,
    body: 'pro14',
    colours: PRO_COLOURS,
    variants: [
      { id: 'm4pro-12-16', chip: 'M4 Pro', cpu: 12, gpu: 16, ram: [24, 48], storage: [512, TB(1), TB(2), TB(4)], charger_w: 70 },
      { id: 'm4pro-14-20', chip: 'M4 Pro', cpu: 14, gpu: 20, ram: [24, 48], storage: [512, TB(1), TB(2), TB(4)], charger_w: 96 },
      { id: 'm4max-14-32', chip: 'M4 Max', cpu: 14, gpu: 32, ram: [36], storage: [TB(1), TB(2), TB(4), TB(8)], charger_w: 96 },
      { id: 'm4max-16-40', chip: 'M4 Max', cpu: 16, gpu: 40, ram: [48, 64, 128], storage: [TB(1), TB(2), TB(4), TB(8)], charger_w: 96 },
    ],
    specs_url: 'https://support.apple.com/en-us/121553',
  },
  {
    id: 'mbp16-m4pro',
    model_id: 'mbp-16-m4-2024',
    name: 'MacBook Pro 16" M4 Pro / M4 Max',
    family: 'MacBook Pro',
    generation: 'M4',
    display_in: 16.2,
    release_label: 'Nov 2024',
    year: 2024,
    body: 'pro16',
    colours: PRO_COLOURS,
    variants: [
      { id: 'm4pro-14-20', chip: 'M4 Pro', cpu: 14, gpu: 20, ram: [24, 48], storage: [512, TB(1), TB(2), TB(4)], charger_w: 140 },
      { id: 'm4max-14-32', chip: 'M4 Max', cpu: 14, gpu: 32, ram: [36], storage: [TB(1), TB(2), TB(4), TB(8)], charger_w: 140 },
      { id: 'm4max-16-40', chip: 'M4 Max', cpu: 16, gpu: 40, ram: [48, 64, 128], storage: [TB(1), TB(2), TB(4), TB(8)], charger_w: 140 },
    ],
    specs_url: 'https://support.apple.com/en-us/121554',
  },
  {
    id: 'mbp14-m4',
    model_id: 'mbp-14-m4-2024',
    name: 'MacBook Pro 14" M4',
    family: 'MacBook Pro',
    generation: 'M4',
    display_in: 14.2,
    release_label: 'Nov 2024',
    year: 2024,
    body: 'pro14',
    colours: PRO_COLOURS,
    variants: [
      { id: 'm4-10-10', chip: 'M4', cpu: 10, gpu: 10, ram: [16, 24, 32], storage: [512, TB(1), TB(2)], charger_w: 70 },
    ],
    specs_url: 'https://support.apple.com/en-us/121552',
  },
  // ── M3 ────────────────────────────────────────────────────────────────
  {
    id: 'mba13-m3',
    model_id: 'mba-13-m3-2024',
    name: 'MacBook Air 13" M3',
    family: 'MacBook Air',
    generation: 'M3',
    display_in: 13.6,
    release_label: '2024',
    year: 2024,
    body: 'air13',
    colours: AIR_COLOURS_M3,
    variants: [
      { id: 'm3-8-8', chip: 'M3', cpu: 8, gpu: 8, ram: [8, 16, 24], storage: [256, 512, TB(1), TB(2)], charger_w: 30 },
      { id: 'm3-8-10', chip: 'M3', cpu: 8, gpu: 10, ram: [8, 16, 24], storage: [256, 512, TB(1), TB(2)], charger_w: 35 },
    ],
    specs_url: 'https://support.apple.com/en-us/118551',
  },
  {
    id: 'mba15-m3',
    model_id: 'mba-15-m3-2024',
    name: 'MacBook Air 15" M3',
    family: 'MacBook Air',
    generation: 'M3',
    display_in: 15.3,
    release_label: '2024',
    year: 2024,
    body: 'air15',
    colours: AIR_COLOURS_M3,
    variants: [
      { id: 'm3-8-10', chip: 'M3', cpu: 8, gpu: 10, ram: [8, 16, 24], storage: [256, 512, TB(1), TB(2)], charger_w: 35 },
    ],
    specs_url: 'https://support.apple.com/en-us/118552',
  },
  {
    id: 'mbp14-m3pro',
    model_id: 'mbp-14-m3-2023',
    name: 'MacBook Pro 14" M3 Pro / M3 Max',
    family: 'MacBook Pro',
    generation: 'M3',
    display_in: 14.2,
    release_label: 'Nov 2023',
    year: 2023,
    body: 'pro14',
    colours: PRO_COLOURS,
    variants: [
      { id: 'm3pro-11-14', chip: 'M3 Pro', cpu: 11, gpu: 14, ram: [18, 36], storage: [512, TB(1), TB(2), TB(4)], charger_w: 70 },
      { id: 'm3pro-12-18', chip: 'M3 Pro', cpu: 12, gpu: 18, ram: [18, 36], storage: [512, TB(1), TB(2), TB(4)], charger_w: 96 },
      { id: 'm3max-14-30', chip: 'M3 Max', cpu: 14, gpu: 30, ram: [36, 96], storage: [TB(1), TB(2), TB(4), TB(8)], charger_w: 96 },
      { id: 'm3max-16-40', chip: 'M3 Max', cpu: 16, gpu: 40, ram: [48, 64, 128], storage: [TB(1), TB(2), TB(4), TB(8)], charger_w: 96 },
    ],
    specs_url: 'https://support.apple.com/en-us/117736',
  },
  {
    id: 'mbp16-m3pro',
    model_id: 'mbp-16-m3-2023',
    name: 'MacBook Pro 16" M3 Pro / M3 Max',
    family: 'MacBook Pro',
    generation: 'M3',
    display_in: 16.2,
    release_label: 'Nov 2023',
    year: 2023,
    body: 'pro16',
    colours: PRO_COLOURS,
    variants: [
      { id: 'm3pro-12-18', chip: 'M3 Pro', cpu: 12, gpu: 18, ram: [18, 36], storage: [512, TB(1), TB(2), TB(4)], charger_w: 140 },
      { id: 'm3max-14-30', chip: 'M3 Max', cpu: 14, gpu: 30, ram: [36, 96], storage: [TB(1), TB(2), TB(4), TB(8)], charger_w: 140 },
      { id: 'm3max-16-40', chip: 'M3 Max', cpu: 16, gpu: 40, ram: [48, 64, 128], storage: [TB(1), TB(2), TB(4), TB(8)], charger_w: 140 },
    ],
    specs_url: 'https://support.apple.com/en-us/117737',
  },
  {
    id: 'mbp14-m3',
    model_id: 'mbp-14-m3-2023',
    name: 'MacBook Pro 14" M3',
    family: 'MacBook Pro',
    generation: 'M3',
    display_in: 14.2,
    release_label: 'Nov 2023',
    year: 2023,
    body: 'pro14',
    colours: ['Space Gray', 'Silver'],
    variants: [
      { id: 'm3-8-10', chip: 'M3', cpu: 8, gpu: 10, ram: [8, 16, 24], storage: [512, TB(1), TB(2)], charger_w: 70 },
    ],
    specs_url: 'https://support.apple.com/en-us/117735',
  },
];

export function colourSlug(colour: string) {
  return colour.toLowerCase().replace(/[^a-z0-9]+/g, '-');
}

/** Public path of Apple's product image for this body + colour */
export function productImage(p: Pick<NewMacProduct, 'body' | 'colours'>, colour?: string) {
  return `/catalogue/${p.body}-${colourSlug(colour ?? p.colours[0])}.jpg`;
}

export function findNewMac(productId: string) {
  return NEW_MACBOOKS.find((p) => p.id === productId);
}

export interface SealedConfig {
  productId: string;
  variantId: string;
  ram_gb: number;
  storage_gb: number;
  colour: string;
}

/** Checks a picked config against Apple's options; returns the matched rows or an error */
export function resolveSealedConfig(c: SealedConfig):
  | { ok: true; product: NewMacProduct; variant: ChipVariant }
  | { ok: false; error: string } {
  const product = findNewMac(c.productId);
  if (!product) return { ok: false, error: 'Unknown model' };
  const variant = product.variants.find((v) => v.id === c.variantId);
  if (!variant) return { ok: false, error: `${product.name} has no such chip option` };
  if (!variant.ram.includes(c.ram_gb))
    return { ok: false, error: `${variant.chip} ${variant.cpu}-core/${variant.gpu}-core comes with ${variant.ram.join(', ')} GB memory only` };
  if (!variant.storage.includes(c.storage_gb)) return { ok: false, error: 'That storage size is not offered for this chip' };
  if (!product.colours.includes(c.colour)) return { ok: false, error: `${product.name} comes in ${product.colours.join(', ')}` };
  return { ok: true, product, variant };
}
