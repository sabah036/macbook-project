import { NextResponse } from 'next/server';
import { calculateDaysInStock } from '@/lib/format/currency';
import { buildListingTitle } from '@/lib/listings/template-builder';
import { checkedPriceFor } from '@/lib/pricing/used-price';
import { getSupabaseServerClient } from '@/lib/supabase/server';

const CHANNEL_LABEL: Record<string, string> = {
  walk_in: 'Walk-in',
  website: 'Website',
  facebook: 'Facebook',
};

const RANGE_DAYS: Record<string, number | null> = { '30d': 30, '90d': 90, '12m': 365, all: null };
const MONTHS_SHOWN = 6;

function one<T>(v: T | T[] | null | undefined): T | undefined {
  return Array.isArray(v) ? v[0] : (v ?? undefined);
}

/** Month key in Dhaka time, e.g. "2026-12" */
function monthKey(d: Date) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Dhaka', year: 'numeric', month: '2-digit' })
    .format(d)
    .slice(0, 7);
}

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const range = searchParams.get('range') ?? '30d';
  const days = range in RANGE_DAYS ? RANGE_DAYS[range] : 30;
  const now = new Date();
  const rangeStart = days === null ? null : new Date(now.getTime() - days * 86_400_000);

  // The monthly chart always shows the last 6 months, whatever the range
  const monthsStart = new Date(now.getFullYear(), now.getMonth() - (MONTHS_SHOWN - 1), 1);
  const salesFrom = rangeStart === null ? null : rangeStart < monthsStart ? rangeStart : monthsStart;

  const supabase = getSupabaseServerClient();
  const [unitsRes, salesRes] = await Promise.all([
    supabase
      .from('units')
      .select(
        'id, internal_code, model_family, display_in, chip, ram_gb, storage_gb, release_label, condition_grade, cycle_count, max_capacity_pct, accessories, notes, status, selling_price, discount_price, received_at, unit_financials(cost_price)',
      )
      .neq('status', 'archived'),
    (() => {
      let q = supabase
        .from('sales')
        .select(
          'id, sold_price, sold_at, channel, units(model_family, display_in, chip, supplier:suppliers(id, name), unit_financials(cost_price))',
        );
      if (salesFrom) q = q.gte('sold_at', salesFrom.toISOString());
      return q;
    })(),
  ]);

  if (unitsRes.error || salesRes.error) {
    return NextResponse.json({ error: unitsRes.error?.message || salesRes.error?.message }, { status: 500 });
  }

  // ---- Stock (for sale + on hold), pipeline, age ----
  const stages = { intake: 0, forSale: 0, onHold: 0 };
  let stockCount = 0;
  let stockValue = 0;
  let stockCost = 0;
  const age = [
    { label: '0–7 days', count: 0 },
    { label: '8–30 days', count: 0 },
    { label: '31–60 days', count: 0 },
    { label: '60+ days', count: 0 },
  ];
  const slowMovers: {
    id: string;
    internal_code: string;
    title: string;
    days: number;
    selling_price: number | null;
    status: string;
  }[] = [];
  const pricesToCheck: {
    id: string;
    internal_code: string;
    title: string;
    selling_price: number | null;
    suggested_price: number;
    warning: 'too_cheap' | 'too_expensive';
  }[] = [];

  for (const u of unitsRes.data ?? []) {
    if (u.status === 'draft' || u.status === 'ready') stages.intake++;
    if (u.status !== 'published' && u.status !== 'reserved') continue;
    if (u.status === 'published') stages.forSale++;
    else stages.onHold++;

    stockCount++;
    stockValue += Number(u.selling_price || 0);
    stockCost += Number(one(u.unit_financials)?.cost_price || 0);

    const d = calculateDaysInStock(u.received_at);
    age[d <= 7 ? 0 : d <= 30 ? 1 : d <= 60 ? 2 : 3].count++;
    if (d > 30) {
      slowMovers.push({
        id: u.id,
        internal_code: u.internal_code,
        title: buildListingTitle(u),
        days: d,
        selling_price: u.selling_price,
        status: u.status,
      });
    }

    const priceCheck = checkedPriceFor(u, u.discount_price || u.selling_price);
    if (priceCheck?.warning) {
      pricesToCheck.push({
        id: u.id,
        internal_code: u.internal_code,
        title: buildListingTitle(u),
        selling_price: u.discount_price || u.selling_price,
        suggested_price: priceCheck.price,
        warning: priceCheck.warning,
      });
    }
  }

  // ---- Sales ----
  const months: { key: string; label: string; revenue: number; profit: number; count: number }[] = [];
  for (let i = 0; i < MONTHS_SHOWN; i++) {
    const d = new Date(monthsStart.getFullYear(), monthsStart.getMonth() + i, 15);
    months.push({
      key: monthKey(d),
      label: d.toLocaleString('en-US', { month: 'short' }),
      revenue: 0,
      profit: 0,
      count: 0,
    });
  }
  const monthIndex = new Map(months.map((m, i) => [m.key, i]));

  let salesCount = 0;
  let revenue = 0;
  let salesCost = 0;
  let missingCost = 0;
  const byChannel: Record<string, { label: string; count: number; revenue: number }> = {};
  const byModel: Record<string, { label: string; count: number; revenue: number }> = {};
  const bySupplier: Record<string, { supplierName: string; count: number; revenue: number; profit: number }> = {};

  for (const s of salesRes.data ?? []) {
    const price = Number(s.sold_price || 0);
    const unit = one(s.units);
    const cost = Number(one(unit?.unit_financials)?.cost_price || 0);
    const soldAt = new Date(s.sold_at);

    const mi = monthIndex.get(monthKey(soldAt));
    if (mi !== undefined) {
      months[mi].revenue += price;
      months[mi].profit += price - cost;
      months[mi].count += 1;
    }

    if (rangeStart && soldAt < rangeStart) continue;
    salesCount++;
    revenue += price;
    salesCost += cost;
    if (!cost) missingCost++;

    const ch = s.channel as string;
    byChannel[ch] ??= { label: CHANNEL_LABEL[ch] ?? ch, count: 0, revenue: 0 };
    byChannel[ch].count++;
    byChannel[ch].revenue += price;

    const model = unit
      ? `${unit.model_family ?? 'MacBook'}${unit.display_in ? ` ${Math.floor(Number(unit.display_in))}"` : ''} ${unit.chip ?? ''}`.trim()
      : 'Unknown';
    byModel[model] ??= { label: model, count: 0, revenue: 0 };
    byModel[model].count++;
    byModel[model].revenue += price;

    const sup = one(unit?.supplier);
    const supKey = sup?.id || 'none';
    bySupplier[supKey] ??= { supplierName: sup?.name || 'Walk-in / no supplier', count: 0, revenue: 0, profit: 0 };
    bySupplier[supKey].count++;
    bySupplier[supKey].revenue += price;
    bySupplier[supKey].profit += price - cost;
  }

  return NextResponse.json({
    range,
    stock: {
      count: stockCount,
      sellingValue: stockValue,
      costValue: stockCost,
      potentialProfit: stockValue - stockCost,
      stages,
      age,
    },
    sales: {
      count: salesCount,
      revenue,
      cost: salesCost,
      profit: revenue - salesCost,
      missingCost,
      monthly: months,
      byChannel: Object.values(byChannel).sort((a, b) => b.count - a.count),
      topModels: Object.values(byModel)
        .sort((a, b) => b.count - a.count || b.revenue - a.revenue)
        .slice(0, 5),
      bySupplier: Object.values(bySupplier).sort((a, b) => b.revenue - a.revenue),
    },
    slowMovers: slowMovers.sort((a, b) => b.days - a.days),
    pricesToCheck,
  });
}
