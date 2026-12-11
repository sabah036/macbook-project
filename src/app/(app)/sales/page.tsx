'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { formatBDT } from '@/lib/format/currency';
import { buildListingTitle } from '@/lib/listings/template-builder';

interface SaleRow {
  id: string;
  sold_price: number;
  sold_at: string;
  channel: string;
  payment_method: string;
  customer_name: string | null;
  unit: {
    id: string;
    internal_code: string;
    serial_number: string | null;
    model_family: string | null;
    display_in: number | null;
    chip: string | null;
    ram_gb: number | null;
    storage_gb: number | null;
  } | null;
}

export default function SalesPage() {
  const [sales, setSales] = useState<SaleRow[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch('/api/sales')
      .then((r) => r.json())
      .then((d) => {
        setSales(d.sales ?? []);
        setLoading(false);
      })
      .catch(() => setLoading(false));
  }, []);

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-bold text-slate-900">Sales</h1>
        <span className="text-xs text-slate-500">{sales.length} recorded</span>
      </div>

      {loading ? (
        <div className="text-sm text-slate-500 py-8 text-center">Loading sales...</div>
      ) : sales.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white p-6 text-center text-sm text-slate-500">
          No sales recorded yet. Open a unit in Stock to record a sale or process a return.
        </div>
      ) : (
        <div className="space-y-2">
          {sales.map((s) => (
            <Link
              key={s.id}
              href={s.unit ? `/units/${s.unit.id}` : '#'}
              className="block rounded-xl border border-slate-200 bg-white p-3.5 shadow-sm"
            >
              <div className="flex items-center justify-between gap-2">
                <div>
                  <div className="text-xs font-mono text-slate-500">
                    {s.unit?.internal_code} · {s.channel} · {s.payment_method}
                  </div>
                  <div className="font-semibold text-sm text-slate-900">
                    {s.unit ? buildListingTitle(s.unit) : 'MacBook'}
                  </div>
                  {s.customer_name && (
                    <div className="text-xs text-slate-500">Customer: {s.customer_name}</div>
                  )}
                </div>
                <div className="text-right">
                  <div className="font-bold text-sm text-emerald-700">
                    {formatBDT(s.sold_price)}
                  </div>
                  <div className="text-[11px] text-slate-400">
                    {new Date(s.sold_at).toLocaleDateString()}
                  </div>
                </div>
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
