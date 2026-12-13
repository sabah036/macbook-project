'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { Check, Copy, Edit3, RotateCcw } from 'lucide-react';
import { QrLabelSheet } from '@/components/labels/QrLabelSheet';
import { calculateDaysInStock, calculateMargin, formatBDT } from '@/lib/format/currency';
import { buildListingDescription, buildListingTitle } from '@/lib/listings/template-builder';
import { checkedPriceFor } from '@/lib/pricing/used-price';
import type { UnitRecord } from '@/types/inventory';
import { ConditionBadge } from '@/components/units/ConditionBadge';

interface AuditRow {
  id: string;
  actor_name: string;
  source: string;
  field: string;
  old_value: unknown;
  new_value: unknown;
  reason: string | null;
  at: string;
}

interface PriceRow {
  id: string;
  old_price: number | null;
  new_price: number | null;
  changed_at: string;
}

export default function UnitDetailPage() {
  const { id } = useParams<{ id: string }>();
  const [unit, setUnit] = useState<UnitRecord | null>(null);
  const [auditLog, setAuditLog] = useState<AuditRow[]>([]);
  const [priceHistory, setPriceHistory] = useState<PriceRow[]>([]);
  const [copied, setCopied] = useState(false);
  const [saleOpen, setSaleOpen] = useState(false);
  const [returnOpen, setReturnOpen] = useState(false);
  const [soldPrice, setSoldPrice] = useState('');
  const [channel, setChannel] = useState<'walk_in' | 'website' | 'facebook'>('walk_in');
  const [paymentMethod, setPaymentMethod] = useState('Cash');
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [returnReason, setReturnReason] = useState('');
  const [returnOutcome, setReturnOutcome] = useState<'restock' | 'faulty'>('restock');
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const res = await fetch(`/api/units/${id}`);
    if (!res.ok) return;
    const data = await res.json();
    setUnit(data.unit);
    setAuditLog(data.auditLog ?? []);
    setPriceHistory(data.priceHistory ?? []);
    if (data.unit?.selling_price && !soldPrice) {
      setSoldPrice(String(data.unit.discount_price || data.unit.selling_price));
    }
  }, [id, soldPrice]);

  useEffect(() => {
    load();
  }, [load]);

  if (!unit) {
    return <div className="py-12 text-center text-sm text-slate-500">Loading unit...</div>;
  }

  const title = buildListingTitle(unit);
  const description = buildListingDescription(unit);
  const margin = calculateMargin(unit.selling_price, unit.cost_price, unit.discount_price);
  const soldPriceCheck = checkedPriceFor(unit, Number(soldPrice) || null);

  const handleStatusChange = async (status: string, extra?: Record<string, unknown>) => {
    setError(null);
    const res = await fetch(`/api/units/${unit.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status, ...extra }),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error || 'Status update failed');
      return;
    }
    await load();
  };

  const handleRecordSale = async () => {
    setError(null);
    const res = await fetch('/api/sales', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        unit_id: unit.id,
        sold_price: Number(soldPrice),
        channel,
        payment_method: paymentMethod,
        customer_name: customerName || null,
        customer_phone: customerPhone || null,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error || 'Failed to record sale');
      return;
    }
    setSaleOpen(false);
    await load();
  };

  const handleReturn = async () => {
    setError(null);
    const res = await fetch('/api/returns', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        unit_id: unit.id,
        reason: returnReason,
        outcome: returnOutcome,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error || 'Failed to process return');
      return;
    }
    setReturnOpen(false);
    await load();
  };

  const cover =
    unit.unit_photos?.find((p) => p.is_cover && p.display_path) ??
    unit.unit_photos?.find((p) => p.kind === 'product' && p.display_path);
  const price = unit.discount_price || unit.selling_price;
  const forSale = unit.status === 'published' || unit.status === 'reserved';
  const details: [string, string | null][] = [
    ['Serial', unit.serial_number],
    [
      'Battery',
      unit.cycle_count !== null && unit.cycle_count !== undefined
        ? `${unit.cycle_count} cycles${unit.max_capacity_pct ? ` · ${unit.max_capacity_pct}%` : ''}`
        : null,
    ],
    ['Charger', unit.charger_w === 0 ? 'Not included' : unit.charger_w ? `${unit.charger_w} W` : null],
    ['In stock', `${calculateDaysInStock(unit.received_at)} days`],
  ];

  return (
    <div className="space-y-4 pb-10">
      {/* Hero */}
      <div className="overflow-hidden rounded-2xl bg-white shadow-sm">
        {cover?.display_path && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={cover.display_path} alt="" className="aspect-[4/3] w-full object-cover" />
        )}
        <div className="space-y-2 p-4">
          <div className="flex items-center gap-2">
            <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold capitalize ${STATUS_STYLE[unit.status] ?? 'bg-slate-100 text-slate-700'}`}>
              {STATUS_LABEL[unit.status] ?? unit.status}
            </span>
            <ConditionBadge grade={unit.condition_grade} />
            <span className="font-mono text-xs text-slate-500">{unit.internal_code}</span>
            {unit.status === 'reserved' && unit.reserved_until && (
              <span className="text-xs text-amber-700">
                until {new Date(unit.reserved_until).toLocaleString([], { weekday: 'short', hour: '2-digit', minute: '2-digit' })}
              </span>
            )}
          </div>
          <h1 className="text-lg font-bold leading-snug text-slate-900">{title}</h1>
          {price ? (
            <div className="flex items-baseline gap-2">
              <span className="text-2xl font-bold text-slate-900">{formatBDT(price)}</span>
              {unit.discount_price && (
                <span className="text-sm text-slate-400 line-through">{formatBDT(unit.selling_price)}</span>
              )}
            </div>
          ) : null}
        </div>
      </div>

      {(unit.status === 'draft' || unit.status === 'ready') && (
        <Link
          href={`/intake/${unit.id}`}
          className="flex items-center justify-between rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900"
        >
          <span>
            <span className="block font-semibold">Not published yet</span>
            <span className="text-xs">Finish the details to put it in Stock.</span>
          </span>
          <span className="font-semibold">Continue →</span>
        </Link>
      )}

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">{error}</div>
      )}

      {/* Actions: the main job here is selling it */}
      {forSale && !saleOpen && (
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => setSaleOpen(true)}
            className="flex-1 rounded-xl bg-slate-900 py-3.5 text-sm font-semibold text-white"
          >
            Record sale
          </button>
          {unit.status === 'published' ? (
            <button
              type="button"
              onClick={() => handleStatusChange('reserved', { reserve_days: 2 })}
              className="rounded-xl border border-slate-300 bg-white px-4 py-3.5 text-sm font-semibold text-slate-800"
            >
              Hold 2 days
            </button>
          ) : (
            <button
              type="button"
              onClick={() => handleStatusChange(unit.pre_reserve_status || 'published')}
              className="rounded-xl border border-slate-300 bg-white px-4 py-3.5 text-sm font-semibold text-slate-800"
            >
              Release hold
            </button>
          )}
        </div>
      )}

      {saleOpen && (
        <div className="space-y-3 rounded-2xl bg-white p-4 shadow-sm">
          <h2 className="font-semibold text-slate-900">Record sale</h2>
          <label className="block space-y-1 text-sm">
            <span className="text-xs font-medium text-slate-600">Sold for (BDT)</span>
            <input
              type="number"
              inputMode="numeric"
              value={soldPrice}
              onChange={(e) => setSoldPrice(e.target.value)}
              className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-base font-semibold"
            />
          </label>
          {soldPriceCheck?.warning && (
            <div
              className={`rounded-lg px-2.5 py-1.5 text-xs font-medium ${
                soldPriceCheck.warning === 'too_cheap' ? 'bg-amber-50 text-amber-800' : 'bg-rose-50 text-rose-800'
              }`}
            >
              {soldPriceCheck.warning === 'too_cheap'
                ? `This is well below similar machines (around ${formatBDT(soldPriceCheck.price)}). Worth double-checking.`
                : `This is well above similar machines (around ${formatBDT(soldPriceCheck.price)}).`}
            </div>
          )}
          <div className="space-y-1">
            <span className="text-xs font-medium text-slate-600">Where</span>
            <div className="grid grid-cols-3 gap-1.5">
              {(
                [
                  ['walk_in', 'Walk-in'],
                  ['website', 'Website'],
                  ['facebook', 'Facebook'],
                ] as const
              ).map(([v, l]) => (
                <button
                  key={v}
                  type="button"
                  onClick={() => setChannel(v)}
                  className={`rounded-xl py-2 text-xs font-semibold ${channel === v ? 'bg-slate-900 text-white' : 'border border-slate-300 text-slate-700'}`}
                >
                  {l}
                </button>
              ))}
            </div>
          </div>
          <div className="space-y-1">
            <span className="text-xs font-medium text-slate-600">Payment</span>
            <div className="grid grid-cols-3 gap-1.5">
              {['Cash', 'bKash', 'Card'].map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setPaymentMethod(m)}
                  className={`rounded-xl py-2 text-xs font-semibold ${paymentMethod === m ? 'bg-slate-900 text-white' : 'border border-slate-300 text-slate-700'}`}
                >
                  {m}
                </button>
              ))}
            </div>
          </div>
          <details className="text-sm">
            <summary className="cursor-pointer text-xs font-medium text-sky-700">+ Customer details (optional)</summary>
            <div className="mt-2 space-y-2">
              <input
                type="text"
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                placeholder="Name"
                className="w-full rounded-xl border border-slate-300 px-3 py-2"
              />
              <input
                type="tel"
                value={customerPhone}
                onChange={(e) => setCustomerPhone(e.target.value)}
                placeholder="Phone"
                className="w-full rounded-xl border border-slate-300 px-3 py-2"
              />
            </div>
          </details>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setSaleOpen(false)}
              className="rounded-xl border border-slate-300 px-4 py-3 text-sm font-semibold text-slate-700"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleRecordSale}
              disabled={!Number(soldPrice)}
              className="flex-1 rounded-xl bg-emerald-600 py-3 text-sm font-semibold text-white disabled:bg-slate-300"
            >
              Confirm sale · {Number(soldPrice) ? formatBDT(Number(soldPrice)) : ''}
            </button>
          </div>
        </div>
      )}

      {unit.status === 'sold' && !returnOpen && (
        <button
          type="button"
          onClick={() => setReturnOpen(true)}
          className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-rose-300 bg-white py-3 text-sm font-semibold text-rose-700"
        >
          <RotateCcw className="h-4 w-4" /> Customer returned it
        </button>
      )}

      {returnOpen && (
        <div className="space-y-3 rounded-2xl border border-rose-200 bg-rose-50/40 p-4">
          <h2 className="font-semibold text-rose-900">Process return</h2>
          <input
            type="text"
            value={returnReason}
            onChange={(e) => setReturnReason(e.target.value)}
            placeholder="Reason"
            className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
          />
          <div className="grid grid-cols-2 gap-1.5">
            {(
              [
                ['restock', 'Check & resell'],
                ['faulty', 'Faulty — archive'],
              ] as const
            ).map(([v, l]) => (
              <button
                key={v}
                type="button"
                onClick={() => setReturnOutcome(v)}
                className={`rounded-xl py-2 text-xs font-semibold ${returnOutcome === v ? 'bg-rose-600 text-white' : 'border border-rose-300 bg-white text-rose-800'}`}
              >
                {l}
              </button>
            ))}
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setReturnOpen(false)}
              className="rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm font-semibold text-slate-700"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleReturn}
              className="flex-1 rounded-xl bg-rose-600 py-3 text-sm font-semibold text-white"
            >
              Submit return
            </button>
          </div>
        </div>
      )}

      {/* Key facts — only what has a value */}
      <dl className="divide-y divide-slate-100 overflow-hidden rounded-2xl bg-white text-sm shadow-sm">
        {details
          .filter(([, v]) => v)
          .map(([k, v]) => (
            <div key={k} className="flex justify-between gap-4 px-4 py-3">
              <dt className="text-slate-500">{k}</dt>
              <dd className={`text-right font-medium text-slate-900 ${k === 'Serial' ? 'font-mono' : ''}`}>{v}</dd>
            </div>
          ))}
        {unit.cost_price ? (
          <div className="flex justify-between gap-4 px-4 py-3">
            <dt className="text-slate-500">Cost · margin (owner only)</dt>
            <dd className="text-right font-medium text-slate-900">
              {formatBDT(unit.cost_price)}
              {margin && <span className="text-emerald-700"> · {margin.marginPct}%</span>}
            </dd>
          </div>
        ) : null}
      </dl>

      {forSale && (
        <div className="space-y-2 rounded-2xl bg-white p-4 shadow-sm">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900">Listing text</h2>
            <button
              type="button"
              onClick={() => {
                navigator.clipboard.writeText(`${title}\n\n${description}`);
                setCopied(true);
                setTimeout(() => setCopied(false), 2000);
              }}
              className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2.5 py-1.5 text-xs font-semibold text-slate-800"
            >
              {copied ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
              {copied ? 'Copied' : 'Copy for website'}
            </button>
          </div>
          <pre className="max-h-40 overflow-y-auto whitespace-pre-wrap rounded-xl bg-slate-50 p-3 font-sans text-xs text-slate-700">
            {description}
          </pre>
        </div>
      )}

      {/* Secondary stuff folded away */}
      <div className="divide-y divide-slate-100 overflow-hidden rounded-2xl bg-white shadow-sm">
        <Link href={`/intake/${unit.id}`} className="flex items-center gap-2 px-4 py-3.5 text-sm font-medium text-slate-800">
          <Edit3 className="h-4 w-4 text-slate-400" /> Edit details
        </Link>
        <details>
          <summary className="cursor-pointer list-none px-4 py-3.5 text-sm font-medium text-slate-800">
            Print QR label
          </summary>
          <div className="px-4 pb-4">
            <QrLabelSheet units={[{ id: unit.id, internal_code: unit.internal_code, title, serial_number: unit.serial_number }]} />
          </div>
        </details>
        <details>
          <summary className="cursor-pointer list-none px-4 py-3.5 text-sm font-medium text-slate-800">
            History
          </summary>
          <div className="space-y-3 px-4 pb-4 text-xs">
            {priceHistory.length > 0 && (
              <div className="space-y-1">
                <div className="font-semibold text-slate-500">Price changes</div>
                {priceHistory.map((p) => (
                  <div key={p.id} className="flex justify-between">
                    <span>
                      {p.old_price ? formatBDT(p.old_price) : 'Set'} → {formatBDT(p.new_price)}
                    </span>
                    <span className="text-slate-400">{new Date(p.changed_at).toLocaleDateString()}</span>
                  </div>
                ))}
              </div>
            )}
            <div className="space-y-1">
              <div className="font-semibold text-slate-500">Activity</div>
              {auditLog.map((a) => (
                <div key={a.id} className="flex justify-between gap-3 border-b border-slate-100 pb-1">
                  <span className="text-slate-700">{a.reason || describeChange(a.field)}</span>
                  <span className="shrink-0 text-slate-400">{new Date(a.at).toLocaleDateString()}</span>
                </div>
              ))}
            </div>
          </div>
        </details>
      </div>
    </div>
  );
}

const STATUS_LABEL: Record<string, string> = {
  draft: 'Draft',
  ready: 'Not published',
  published: 'For sale',
  reserved: 'On hold',
  sold: 'Sold',
  returned: 'Returned',
  archived: 'Archived',
};
const STATUS_STYLE: Record<string, string> = {
  published: 'bg-emerald-100 text-emerald-800',
  reserved: 'bg-amber-100 text-amber-800',
  sold: 'bg-purple-100 text-purple-800',
  returned: 'bg-rose-100 text-rose-800',
};

/** Human wording for audit rows instead of raw column names */
function describeChange(field: string): string {
  const map: Record<string, string> = {
    status: 'Status changed',
    selling_price: 'Price changed',
    discount_price: 'Discount changed',
    condition_grade: 'Condition updated',
    accessories: 'Accessories updated',
    serial_number: 'Serial updated',
    listing_id: 'Listing updated',
    unit_update: 'Details edited',
  };
  return map[field] ?? 'Details edited';
}
