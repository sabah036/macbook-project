/**
 * Format an integer BDT amount using Bangladeshi / South Asian grouping (e.g. 1,25,000).
 */
export function formatBDT(amount: number | null | undefined): string {
  if (amount === null || amount === undefined || Number.isNaN(amount)) {
    return '—';
  }
  const rounded = Math.round(amount);
  const formatted = new Intl.NumberFormat('en-IN', {
    maximumFractionDigits: 0,
  }).format(rounded);
  return `৳${formatted}`;
}

export interface MarginSummary {
  profit: number;
  marginPct: number;
}

export function calculateMargin(
  sellingPrice: number | null | undefined,
  costPrice: number | null | undefined,
  discountPrice?: number | null,
): MarginSummary | null {
  const effectiveSell =
    discountPrice && discountPrice > 0 ? discountPrice : sellingPrice;
  if (!effectiveSell || !costPrice || costPrice <= 0) return null;
  const profit = effectiveSell - costPrice;
  const marginPct = Math.round((profit / effectiveSell) * 1000) / 10;
  return { profit, marginPct };
}

export function calculateDaysInStock(receivedAt: string | Date): number {
  const start = new Date(receivedAt).getTime();
  if (Number.isNaN(start)) return 0;
  const diffMs = Math.max(0, Date.now() - start);
  return Math.floor(diffMs / (1000 * 60 * 60 * 24));
}

/** Short BDT for chart labels: ৳95k, ৳1.5L (lakh), ৳1.2Cr (crore) */
export function formatBDTCompact(amount: number | null | undefined): string {
  if (amount === null || amount === undefined || Number.isNaN(amount)) return '—';
  const a = Math.abs(amount);
  // Up to 2 decimals below 10 so gridlines read exactly (1.25L), trailing zeros dropped
  const trim = (n: number) => String(Number(n.toFixed(n >= 10 ? 0 : 2)));
  if (a >= 1e7) return `৳${trim(amount / 1e7)}Cr`;
  if (a >= 1e5) return `৳${trim(amount / 1e5)}L`;
  if (a >= 1e3) return `৳${trim(amount / 1e3)}k`;
  return `৳${Math.round(amount)}`;
}

/** Parse what an owner types for a price: "95000", "95,000", "95k", "1.2L", "1.2 lakh". */
export function parseBDT(input: string): number | null {
  const s = input.trim().toLowerCase().replace(/[,৳\s]|tk|bdt/g, '');
  const m = s.match(/^(\d+(?:\.\d+)?)(k|l|lac|lakh|lakhs)?$/);
  if (!m) return null;
  const n = Number(m[1]) * (m[2] === 'k' ? 1000 : m[2] ? 100000 : 1);
  return Number.isFinite(n) && n > 0 ? Math.round(n) : null;
}
