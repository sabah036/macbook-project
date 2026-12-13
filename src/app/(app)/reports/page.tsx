'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { ArrowRight, Download, Loader2 } from 'lucide-react';
import { BarList, ColumnChart, SERIES, SegmentedBar } from '@/components/charts/Charts';
import { formatBDT, formatBDTCompact } from '@/lib/format/currency';

interface ReportPayload {
  range: string;
  stock: {
    count: number;
    sellingValue: number;
    costValue: number;
    potentialProfit: number;
    stages: { intake: number; forSale: number; onHold: number };
    age: { label: string; count: number }[];
  };
  sales: {
    count: number;
    revenue: number;
    cost: number;
    profit: number;
    missingCost: number;
    monthly: { key: string; label: string; revenue: number; profit: number; count: number }[];
    byChannel: { label: string; count: number; revenue: number }[];
    topModels: { label: string; count: number; revenue: number }[];
    bySupplier: { supplierName: string; count: number; revenue: number; profit: number }[];
  };
  slowMovers: {
    id: string;
    internal_code: string;
    title: string;
    days: number;
    selling_price: number | null;
    status: string;
  }[];
  pricesToCheck: {
    id: string;
    internal_code: string;
    title: string;
    selling_price: number | null;
    suggested_price: number;
    warning: 'too_cheap' | 'too_expensive';
  }[];
}

const RANGES = [
  { id: '30d', label: '30 days' },
  { id: '90d', label: '90 days' },
  { id: '12m', label: '12 months' },
  { id: 'all', label: 'All time' },
];

function Card({ title, sub, children }: { title: string; sub?: string; children: React.ReactNode }) {
  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-4">
      <h2 className="text-sm font-semibold text-slate-900">{title}</h2>
      {sub && <p className="mb-3 text-[11px] text-slate-500">{sub}</p>}
      {!sub && <div className="mb-3" />}
      {children}
    </section>
  );
}

function Stat({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-3.5">
      <div className="text-xs text-slate-500">{label}</div>
      <div className="mt-1 text-xl font-bold tabular-nums text-slate-900">{value}</div>
      {note && <div className="mt-0.5 text-[11px] text-slate-500">{note}</div>}
    </div>
  );
}

export default function DashboardPage() {
  const [range, setRange] = useState('30d');
  const [data, setData] = useState<ReportPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setLoading(true);
    fetch(`/api/reports?range=${range}`)
      .then(async (r) => {
        const body = await r.json();
        if (!r.ok) throw new Error(body.error || 'Could not load the dashboard');
        setData(body);
        setError(null);
      })
      .catch((e: Error) => setError(e.message))
      .finally(() => setLoading(false));
  }, [range]);

  const rangeLabel = RANGES.find((r) => r.id === range)?.label.toLowerCase() ?? '';

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-xl font-bold text-slate-900">Dashboard</h1>
        <div className="flex gap-2">
          <a
            href="/api/reports/export?type=inventory&format=csv"
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700"
          >
            <Download className="h-3.5 w-3.5" /> Stock CSV
          </a>
          <a
            href="/api/reports/export?type=sales&format=xlsx"
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700"
          >
            <Download className="h-3.5 w-3.5" /> Sales Excel
          </a>
        </div>
      </div>

      {/* One filter row; it drives the sales numbers below */}
      <div className="flex items-center gap-1.5 overflow-x-auto">
        {RANGES.map((r) => (
          <button
            key={r.id}
            type="button"
            onClick={() => setRange(r.id)}
            className={`shrink-0 rounded-full px-3 py-1.5 text-xs font-semibold ${
              range === r.id ? 'bg-slate-900 text-white' : 'border border-slate-300 bg-white text-slate-700'
            }`}
          >
            {r.label}
          </button>
        ))}
        {loading && data && <Loader2 className="ml-1 h-4 w-4 animate-spin text-slate-400" />}
      </div>

      {error && <div className="rounded-xl bg-rose-50 px-3 py-2 text-sm text-rose-800">{error}</div>}

      {!data ? (
        <div className="py-10 text-center text-sm text-slate-500">Loading dashboard…</div>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Stat label={`Revenue · ${rangeLabel}`} value={formatBDT(data.sales.revenue)} />
            <Stat
              label={`Profit · ${rangeLabel}`}
              value={formatBDT(data.sales.profit)}
              note={data.sales.missingCost > 0 ? `${data.sales.missingCost} sale(s) have no cost price` : undefined}
            />
            <Stat label={`MacBooks sold · ${rangeLabel}`} value={String(data.sales.count)} />
            <Stat
              label="Stock value (for sale + on hold)"
              value={formatBDT(data.stock.sellingValue)}
              note={`${data.stock.count} MacBook${data.stock.count === 1 ? '' : 's'}`}
            />
          </div>

          <Card title="Sales revenue by month" sub="Last 6 months, in BDT · tap a month for details">
            <ColumnChart
              data={data.sales.monthly.map((m) => ({ key: m.key, label: m.label, value: m.revenue }))}
              format={formatBDTCompact}
              tooltip={(i) => {
                const m = data.sales.monthly[i];
                return [
                  `${m.label} ${m.key.slice(0, 4)}`,
                  `Revenue ${formatBDT(m.revenue)}`,
                  `Profit ${formatBDT(m.profit)}`,
                  `${m.count} sold`,
                ];
              }}
            />
          </Card>

          <Card title="Stock pipeline" sub="MacBooks by stage right now">
            <SegmentedBar
              parts={[
                { label: 'In intake', value: data.stock.stages.intake, color: SERIES[2], hint: 'not published' },
                { label: 'For sale', value: data.stock.stages.forSale, color: SERIES[0] },
                { label: 'On hold', value: data.stock.stages.onHold, color: SERIES[1] },
              ]}
            />
            {data.stock.stages.intake > 0 && (
              <Link href="/intake" className="mt-3 inline-flex items-center gap-1 text-xs font-semibold text-sky-700">
                Finish intake <ArrowRight className="h-3 w-3" />
              </Link>
            )}
          </Card>

          <div className="grid gap-4 md:grid-cols-2">
            <Card title="Sales by channel" sub={`MacBooks sold · ${rangeLabel}`}>
              <BarList
                data={data.sales.byChannel.map((c) => ({ label: c.label, value: c.count }))}
                format={(v) => String(v)}
                tooltip={(i) => {
                  const c = data.sales.byChannel[i];
                  return [c.label, `${c.count} sold`, formatBDT(c.revenue)];
                }}
                emptyText="No sales in this period"
              />
            </Card>
            <Card title="Best-selling models" sub={`Top 5 by MacBooks sold · ${rangeLabel}`}>
              <BarList
                data={data.sales.topModels.map((m) => ({ label: m.label, value: m.count }))}
                format={(v) => String(v)}
                tooltip={(i) => {
                  const m = data.sales.topModels[i];
                  return [m.label, `${m.count} sold`, formatBDT(m.revenue)];
                }}
                emptyText="No sales in this period"
              />
            </Card>
          </div>

          <Card title="Time in stock" sub="MacBooks for sale or on hold, by days since received">
            <BarList
              data={data.stock.age.map((a) => ({ label: a.label, value: a.count }))}
              format={(v) => String(v)}
              emptyText="Nothing in stock"
            />
          </Card>

          {data.slowMovers.length > 0 && (
            <Card title="Slow movers" sub="In stock for more than 30 days: consider a price drop">
              <div className="divide-y divide-slate-100 text-sm">
                {data.slowMovers.map((u) => (
                  <Link
                    key={u.id}
                    href={`/units/${u.id}`}
                    className="flex items-center justify-between gap-2 py-2 hover:bg-slate-50"
                  >
                    <div className="min-w-0">
                      <div className="truncate font-medium text-slate-900">{u.title}</div>
                      <div className="font-mono text-[11px] text-slate-500">{u.internal_code}</div>
                    </div>
                    <span className="shrink-0 text-xs font-semibold text-slate-700">
                      {u.days} days · {formatBDT(u.selling_price)}
                    </span>
                  </Link>
                ))}
              </div>
            </Card>
          )}

          {data.pricesToCheck.length > 0 && (
            <Card title="Prices to check" sub="Far from similar used-MacBook asking prices">
              <div className="divide-y divide-slate-100 text-sm">
                {data.pricesToCheck.map((u) => (
                  <Link
                    key={u.id}
                    href={`/units/${u.id}`}
                    className="flex items-center justify-between gap-2 py-2 hover:bg-slate-50"
                  >
                    <div className="min-w-0">
                      <div className="truncate font-medium text-slate-900">{u.title}</div>
                      <div className="font-mono text-[11px] text-slate-500">{u.internal_code}</div>
                    </div>
                    <span
                      className={`shrink-0 rounded-md px-2 py-0.5 text-xs font-semibold ${
                        u.warning === 'too_cheap' ? 'bg-amber-50 text-amber-800' : 'bg-rose-50 text-rose-800'
                      }`}
                    >
                      {formatBDT(u.selling_price)} · suggested {formatBDT(u.suggested_price)}
                    </span>
                  </Link>
                ))}
              </div>
            </Card>
          )}

          {data.sales.bySupplier.length > 0 && (
            <Card title="Sales by supplier" sub={rangeLabel}>
              <div className="divide-y divide-slate-100 text-sm">
                {data.sales.bySupplier.map((s) => (
                  <div key={s.supplierName} className="flex justify-between gap-2 py-2">
                    <span className="min-w-0 truncate">
                      {s.supplierName} <span className="text-slate-500">· {s.count} sold</span>
                    </span>
                    <span className="shrink-0 text-right text-xs">
                      <span className="font-semibold">{formatBDT(s.revenue)}</span>
                      <span className="block text-slate-500">profit {formatBDT(s.profit)}</span>
                    </span>
                  </div>
                ))}
              </div>
            </Card>
          )}
        </>
      )}
    </div>
  );
}
