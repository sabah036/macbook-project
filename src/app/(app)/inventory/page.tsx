'use client';

import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Archive,
  Camera,
  ChevronLeft,
  ChevronRight,
  Laptop,
  MoreVertical,
  PackageCheck,
  PauseCircle,
  Plus,
  RotateCcw,
  Search,
  ShoppingBag,
  SlidersHorizontal,
  Sparkles,
  X,
} from 'lucide-react';
import { formatBDT } from '@/lib/format/currency';
import { buildListingTitle } from '@/lib/listings/template-builder';
import { checkedPriceFor } from '@/lib/pricing/used-price';
import type { UnitRecord } from '@/types/inventory';
import { ConditionBadge } from '@/components/units/ConditionBadge';
import { parseConditionFilter, type ConditionFilter } from '@/lib/units/condition';

type InventoryRow = UnitRecord & { days_in_stock: number };

const STATUS_BADGE: Record<string, string> = {
  draft: 'bg-slate-100 text-slate-700',
  ready: 'bg-sky-100 text-sky-800',
  published: 'bg-emerald-100 text-emerald-800',
  reserved: 'bg-amber-100 text-amber-800',
  sold: 'bg-purple-100 text-purple-800',
  returned: 'bg-rose-100 text-rose-800',
  archived: 'bg-slate-100 text-slate-400',
};

// Drafts/ready units live in Intake, not here. "Sold" is included so a sale can be
// looked up without leaving Stock, even though the day-to-day view is what's for sale.
const STATUS_CHIPS: { value: string; label: string }[] = [
  { value: 'published,reserved', label: 'For sale' },
  { value: 'published', label: 'Available' },
  { value: 'reserved', label: 'On hold' },
  { value: 'sold', label: 'Sold' },
];

const SALE_CHANNELS = [
  ['walk_in', 'Walk-in'],
  ['website', 'Website'],
  ['facebook', 'Facebook'],
] as const;
const PAYMENT_METHODS = ['Cash', 'bKash', 'Card'];

const CONDITION_CHIPS: { value: ConditionFilter; label: string }[] = [
  { value: 'any', label: 'All' },
  { value: 'new', label: 'New' },
  { value: 'used', label: 'Pre-owned' },
];
const PAGE_SIZE = 20;

/** Page numbers to show around the current page, with gaps: 1 … 4 5 6 … 12 */
function pageList(page: number, pages: number): (number | null)[] {
  const want = new Set([1, pages, page - 1, page, page + 1].filter((n) => n >= 1 && n <= pages));
  const sorted = [...want].sort((a, b) => a - b);
  const out: (number | null)[] = [];
  sorted.forEach((n, i) => {
    if (i > 0 && n - sorted[i - 1] > 1) out.push(null);
    out.push(n);
  });
  return out;
}

const CHIPS = ['M1', 'M1 Pro', 'M2', 'M2 Pro', 'M3', 'M3 Pro', 'M4', 'M4 Pro', 'Intel'];
const RAMS = [8, 16, 18, 24, 32, 36, 48, 64];
const AGES = [
  { value: '15', label: '15+ days' },
  { value: '30', label: '30+ days (slow)' },
];

function Chip({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`shrink-0 rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
        active ? 'bg-slate-900 text-white' : 'bg-white text-slate-700 border border-slate-200'
      }`}
    >
      {children}
    </button>
  );
}

export default function InventoryPage() {
  const [showAdd, setShowAdd] = useState(false);
  const [units, setUnits] = useState<InventoryRow[]>([]);
  const [q, setQRaw] = useState('');
  const [status, setStatusRaw] = useState('published,reserved');
  const [chip, setChipRaw] = useState('');
  const [ram, setRamRaw] = useState('');
  const [minDays, setMinDaysRaw] = useState('');
  const [loading, setLoading] = useState(true);
  const [showFilters, setShowFilters] = useState(false);
  const [condition, setConditionRaw] = useState<ConditionFilter>('any');
  // Paging: the page number is kept in the URL (?page=3) so Back from a unit returns here.
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [pages, setPages] = useState(1);
  // false until page and condition have been read from the URL: nothing is fetched or rewritten before
  const [restored, setRestored] = useState(false);

  // Row actions: a per-row "⋮" menu for status changes, and a sheet for recording a sale
  const [menuForId, setMenuForId] = useState<string | null>(null);
  const [rowBusyId, setRowBusyId] = useState<string | null>(null);
  const [rowError, setRowError] = useState<string | null>(null);
  const [saleUnit, setSaleUnit] = useState<InventoryRow | null>(null);
  const [soldPrice, setSoldPrice] = useState('');
  const [channel, setChannel] = useState<(typeof SALE_CHANNELS)[number][0]>('walk_in');
  const [paymentMethod, setPaymentMethod] = useState('Cash');
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [saleSaving, setSaleSaving] = useState(false);
  const [saleError, setSaleError] = useState<string | null>(null);

  const activeFilterCount = [chip, ram, minDays].filter(Boolean).length;

  // Restore page and condition from the URL once, on first load
  useEffect(() => {
    const sp = new URLSearchParams(window.location.search);
    const p = Number(sp.get('page'));
    if (p > 1) setPage(Math.floor(p));
    setConditionRaw(parseConditionFilter(sp.get('condition')));
    setRestored(true);
  }, []);

  // Any change of search or filters starts again at page 1 (done in the setters, so restoring
  // the page from the URL on first load is never undone)
  const filterSetter =
    <T,>(set: (v: T) => void) =>
    (v: T) => {
      set(v);
      setPage(1);
    };
  const setQ = filterSetter(setQRaw);
  const setStatus = filterSetter(setStatusRaw);
  const setChip = filterSetter(setChipRaw);
  const setRam = filterSetter(setRamRaw);
  const setMinDays = filterSetter(setMinDaysRaw);
  const setCondition = filterSetter(setConditionRaw);

  // Keep the URL in step without adding history entries
  useEffect(() => {
    if (!restored) return;
    const url = new URL(window.location.href);
    if (page > 1) url.searchParams.set('page', String(page));
    else url.searchParams.delete('page');
    if (condition !== 'any') url.searchParams.set('condition', condition);
    else url.searchParams.delete('condition');
    window.history.replaceState(window.history.state, '', url);
  }, [page, condition, restored]);

  const fetchUnits = useCallback(() => {
    const params = new URLSearchParams();
    params.set('page', String(page));
    params.set('pageSize', String(PAGE_SIZE));
    if (condition !== 'any') params.set('condition', condition);
    if (q) params.set('q', q);
    if (status) params.set('status', status);
    if (chip) params.set('chip', chip);
    if (ram) params.set('ram', ram);
    if (minDays) params.set('minDays', minDays);
    setLoading(true);
    return fetch(`/api/inventory?${params.toString()}`)
      .then((r) => r.json())
      .then((d) => {
        setUnits(d.units ?? []);
        setTotal(d.total ?? (d.units ?? []).length);
        setPages(d.pages ?? 1);
        // A sale or archive can empty the last page: step back to the new last page
        if (d.pages && page > d.pages) setPage(d.pages);
        setLoading(false);
      })
      .catch(() => setLoading(false));
  }, [q, status, chip, ram, minDays, condition, page]);

  useEffect(() => {
    if (!restored) return;
    const timer = setTimeout(() => {
      void fetchUnits();
    }, 180);
    return () => clearTimeout(timer);
  }, [fetchUnits, restored]);

  const changeStatus = async (id: string, newStatus: string, extra?: Record<string, unknown>) => {
    setMenuForId(null);
    setRowBusyId(id);
    setRowError(null);
    const res = await fetch(`/api/units/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: newStatus, ...extra }),
    });
    const data = await res.json().catch(() => ({}));
    setRowBusyId(null);
    if (!res.ok) {
      setRowError(data.error || 'Could not update status');
      return;
    }
    await fetchUnits();
  };

  const openSaleSheet = (u: InventoryRow) => {
    setMenuForId(null);
    setSaleUnit(u);
    setSoldPrice(String(u.discount_price || u.selling_price || ''));
    setChannel('walk_in');
    setPaymentMethod('Cash');
    setCustomerName('');
    setCustomerPhone('');
    setSaleError(null);
  };

  const recordSale = async () => {
    if (!saleUnit) return;
    const price = Number(soldPrice);
    if (!price || price <= 0) {
      setSaleError('Enter a sold price');
      return;
    }
    setSaleSaving(true);
    setSaleError(null);
    const res = await fetch('/api/sales', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        unit_id: saleUnit.id,
        sold_price: price,
        channel,
        payment_method: paymentMethod,
        customer_name: customerName.trim() || null,
        customer_phone: customerPhone.trim() || null,
      }),
    });
    const data = await res.json().catch(() => ({}));
    setSaleSaving(false);
    if (!res.ok) {
      setSaleError(data.error || 'Could not record the sale');
      return;
    }
    setSaleUnit(null);
    await fetchUnits();
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-baseline gap-2">
          <h1 className="text-2xl font-bold text-slate-900">Stock</h1>
          <span className="text-xs font-medium text-slate-500">
            {loading ? '…' : `${total} unit${total === 1 ? '' : 's'}`}
          </span>
        </div>
        <div className="flex items-center gap-2">
        <Link
          href="/inventory/recommend"
          aria-label="Buyer match"
          className="inline-flex items-center gap-1 whitespace-nowrap rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs font-semibold text-slate-800"
        >
          <Sparkles className="h-3.5 w-3.5" /> Match
        </Link>
        <div className="relative">
          <button
            type="button"
            onClick={() => setShowAdd((v) => !v)}
            aria-expanded={showAdd}
            className="inline-flex items-center gap-1 whitespace-nowrap rounded-xl bg-slate-900 px-3 py-2 text-xs font-semibold text-white disabled:opacity-60"
          >
            <Plus className="h-3.5 w-3.5" /> Add MacBook
          </button>
          {showAdd && (
            <>
              <button type="button" aria-label="Close" className="fixed inset-0 z-30 cursor-default" onClick={() => setShowAdd(false)} />
              <div className="absolute right-0 z-40 mt-2 w-64 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl">
                <Link href="/intake/sealed" className="flex items-start gap-3 px-4 py-3 active:bg-slate-50">
                  <PackageCheck className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" />
                  <span>
                    <span className="block text-sm font-semibold text-slate-900">Brand-new (sealed)</span>
                    <span className="block text-xs text-slate-500">Pick from Apple&apos;s list, no photos</span>
                  </span>
                </Link>
                <Link
                  href="/intake/new"
                  className="flex w-full items-start gap-3 border-t border-slate-100 px-4 py-3 text-left active:bg-slate-50"
                >
                  <Camera className="mt-0.5 h-5 w-5 shrink-0 text-sky-600" />
                  <span>
                    <span className="block text-sm font-semibold text-slate-900">Used</span>
                    <span className="block text-xs text-slate-500">Photograph the screens, AI reads specs</span>
                  </span>
                </Link>
              </div>
            </>
          )}
        </div>
        </div>
      </div>

      {/* Search + filter button in one row */}
      <div className="flex gap-2">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Serial, MB-code or model"
            className="w-full rounded-xl border-0 bg-slate-200/70 py-2.5 pl-9 pr-3 text-sm placeholder:text-slate-500 focus:bg-white focus:ring-2 focus:ring-sky-500"
          />
        </div>
        <button
          type="button"
          onClick={() => setShowFilters(true)}
          aria-label="Filters"
          className="relative rounded-xl bg-slate-200/70 px-3 text-slate-700"
        >
          <SlidersHorizontal className="h-4 w-4" />
          {activeFilterCount > 0 && (
            <span className="absolute -right-1 -top-1 flex h-4 w-4 items-center justify-center rounded-full bg-sky-600 text-[10px] font-bold text-white">
              {activeFilterCount}
            </span>
          )}
        </button>
      </div>

      <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none]">
        {STATUS_CHIPS.map((c) => (
          <Chip key={c.value} active={status === c.value} onClick={() => setStatus(c.value)}>
            {c.label}
          </Chip>
        ))}
      </div>

      {/* New / Pre-owned */}
      <div role="group" aria-label="Condition" className="flex rounded-xl bg-slate-200/70 p-0.5">
        {CONDITION_CHIPS.map((c) => (
          <button
            key={c.value}
            type="button"
            aria-pressed={condition === c.value}
            onClick={() => setCondition(c.value)}
            className={`flex-1 rounded-[10px] py-1.5 text-xs font-semibold transition ${
              condition === c.value ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
            }`}
          >
            {c.label}
          </button>
        ))}
      </div>

      {activeFilterCount > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {chip && <FilterTag label={chip} onClear={() => setChip('')} />}
          {ram && <FilterTag label={`${ram} GB`} onClear={() => setRam('')} />}
          {minDays && <FilterTag label={`${minDays}+ days`} onClear={() => setMinDays('')} />}
        </div>
      )}

      {rowError && (
        <div className="flex items-center justify-between gap-2 rounded-xl bg-rose-50 px-3 py-2 text-xs text-rose-800">
          <span>{rowError}</span>
          <button type="button" onClick={() => setRowError(null)} aria-label="Dismiss" className="shrink-0 p-0.5">
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Results: thumbnail rows (Shopify Products on Mobbin) */}
      {loading ? (
        <ul className="divide-y divide-slate-100 overflow-hidden rounded-2xl bg-white">
          {[0, 1, 2, 3].map((i) => (
            <li key={i} className="flex items-center gap-3 p-3">
              <div className="h-14 w-14 animate-pulse rounded-xl bg-slate-200" />
              <div className="flex-1 space-y-2">
                <div className="h-3 w-3/4 animate-pulse rounded bg-slate-200" />
                <div className="h-3 w-1/2 animate-pulse rounded bg-slate-100" />
              </div>
            </li>
          ))}
        </ul>
      ) : units.length === 0 ? (
        <div className="rounded-2xl bg-white px-6 py-12 text-center">
          <Laptop className="mx-auto h-8 w-8 text-slate-300" />
          <p className="mt-2 text-sm font-medium text-slate-700">
            {q || activeFilterCount > 0 ? 'No matching units' : 'Nothing for sale yet'}
          </p>
          <p className="text-xs text-slate-500">
            {q || activeFilterCount > 0
              ? 'Try another search or clear the filters.'
              : 'Units appear here once you publish them from Intake.'}
          </p>
          {!q && activeFilterCount === 0 && (
            <Link
              href="/intake"
              className="mt-4 inline-block rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white"
            >
              Go to Intake
            </Link>
          )}
        </div>
      ) : (
        <ul className="divide-y divide-slate-100 overflow-hidden rounded-2xl bg-white shadow-sm">
          {units.map((u) => {
            const cover =
              u.unit_photos?.find((p) => p.is_cover && p.display_path) ??
              u.unit_photos?.find((p) => p.kind === 'product' && p.display_path);
            const price = u.discount_price || u.selling_price;
            const canAct = u.status === 'published' || u.status === 'reserved';
            const rowBusy = rowBusyId === u.id;
            return (
              <li key={u.id} className="relative flex items-center gap-1 p-3">
                <Link
                  href={`/units/${u.id}`}
                  className="flex min-w-0 flex-1 items-center gap-3 active:opacity-70"
                >
                  <Thumb src={cover?.display_path} />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-semibold text-slate-900">
                      {u.model_family ? buildListingTitle(u) : 'Specs pending'}
                    </div>
                    <div className="mt-0.5 flex items-center gap-1.5 overflow-hidden whitespace-nowrap text-xs text-slate-500">
                      <ConditionBadge grade={u.condition_grade} className="!px-1.5 !py-0 !text-[10px]" />
                      <span className="font-mono">{u.internal_code}</span>
                      <span>·</span>
                      <span className={u.days_in_stock >= 30 ? 'font-medium text-rose-600' : ''}>
                        {u.days_in_stock}d
                      </span>
                      {u.cycle_count !== null && u.cycle_count !== undefined && (
                        <>
                          <span>·</span>
                          <span>{u.cycle_count} cycles</span>
                        </>
                      )}
                    </div>
                  </div>
                  <div className="flex shrink-0 flex-col items-end gap-1">
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-semibold capitalize ${
                        STATUS_BADGE[u.status] || 'bg-slate-100'
                      }`}
                    >
                      {u.status === 'published' ? 'For sale' : u.status === 'reserved' ? 'On hold' : u.status}
                    </span>
                    {price ? (
                      <span className="text-xs font-bold text-slate-900">{formatBDT(price)}</span>
                    ) : (
                      <span className="text-[11px] text-slate-400">No price</span>
                    )}
                  </div>
                </Link>

                {canAct ? (
                  <button
                    type="button"
                    disabled={rowBusy}
                    onClick={() => setMenuForId(menuForId === u.id ? null : u.id)}
                    aria-label="Actions"
                    aria-expanded={menuForId === u.id}
                    className="shrink-0 rounded-lg p-2 text-slate-400 active:bg-slate-100 disabled:opacity-50"
                  >
                    <MoreVertical className="h-4 w-4" />
                  </button>
                ) : (
                  <ChevronRight className="h-4 w-4 shrink-0 text-slate-300" />
                )}

                {menuForId === u.id && (
                  <>
                    <button
                      type="button"
                      aria-label="Close menu"
                      className="fixed inset-0 z-30 cursor-default"
                      onClick={() => setMenuForId(null)}
                    />
                    <div className="absolute right-2 top-full z-40 w-56 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl">
                      <button
                        type="button"
                        onClick={() => openSaleSheet(u)}
                        className="flex w-full items-center gap-2.5 px-4 py-3 text-left active:bg-slate-50"
                      >
                        <ShoppingBag className="h-4 w-4 shrink-0 text-violet-600" />
                        <span className="text-sm font-medium text-slate-900">Mark sold</span>
                      </button>
                      {u.status === 'published' ? (
                        <button
                          type="button"
                          onClick={() => changeStatus(u.id, 'reserved', { reserve_days: 2 })}
                          className="flex w-full items-center gap-2.5 border-t border-slate-100 px-4 py-3 text-left active:bg-slate-50"
                        >
                          <PauseCircle className="h-4 w-4 shrink-0 text-amber-600" />
                          <span className="text-sm font-medium text-slate-900">Put on hold</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => changeStatus(u.id, u.pre_reserve_status || 'published')}
                          className="flex w-full items-center gap-2.5 border-t border-slate-100 px-4 py-3 text-left active:bg-slate-50"
                        >
                          <RotateCcw className="h-4 w-4 shrink-0 text-sky-600" />
                          <span className="text-sm font-medium text-slate-900">Back for sale</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => changeStatus(u.id, 'archived')}
                        className="flex w-full items-center gap-2.5 border-t border-slate-100 px-4 py-3 text-left text-rose-700 active:bg-rose-50"
                      >
                        <Archive className="h-4 w-4 shrink-0" />
                        <span className="text-sm font-medium">Archive</span>
                      </button>
                    </div>
                  </>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {!loading && total > 0 && (
        <nav aria-label="Pages" className="flex flex-col items-center gap-2 pb-2">
          <p className="text-xs text-slate-500">
            Showing {(page - 1) * PAGE_SIZE + 1}–{Math.min(page * PAGE_SIZE, total)} of {total}
          </p>
          {pages > 1 && (
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => {
                  setPage((p) => Math.max(1, p - 1));
                  window.scrollTo({ top: 0 });
                }}
                disabled={page <= 1}
                aria-label="Previous page"
                className="rounded-lg border border-slate-200 bg-white p-2 text-slate-700 disabled:opacity-40"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              {pageList(page, pages).map((n, i) =>
                n === null ? (
                  <span key={`gap-${i}`} className="px-1 text-xs text-slate-400">
                    …
                  </span>
                ) : (
                  <button
                    key={n}
                    type="button"
                    aria-current={n === page ? 'page' : undefined}
                    onClick={() => {
                      setPage(n);
                      window.scrollTo({ top: 0 });
                    }}
                    className={`min-w-9 rounded-lg px-2.5 py-1.5 text-xs font-semibold ${
                      n === page ? 'bg-slate-900 text-white' : 'border border-slate-200 bg-white text-slate-700'
                    }`}
                  >
                    {n}
                  </button>
                ),
              )}
              <button
                type="button"
                onClick={() => {
                  setPage((p) => Math.min(pages, p + 1));
                  window.scrollTo({ top: 0 });
                }}
                disabled={page >= pages}
                aria-label="Next page"
                className="rounded-lg border border-slate-200 bg-white p-2 text-slate-700 disabled:opacity-40"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          )}
        </nav>
      )}

      {/* Filter sheet */}
      {showFilters && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 sm:items-center"
          onClick={() => setShowFilters(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Filters"
            onClick={(e) => e.stopPropagation()}
            className="w-full space-y-4 rounded-t-3xl bg-white px-5 pb-8 pt-2.5 sm:max-w-md sm:rounded-3xl"
          >
            <div className="mx-auto h-1.5 w-10 rounded-full bg-slate-300 sm:hidden" />
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold text-slate-900">Filters</h2>
              <button
                type="button"
                onClick={() => {
                  setChip('');
                  setRam('');
                  setMinDays('');
                }}
                className="text-sm font-medium text-sky-700"
              >
                Clear all
              </button>
            </div>
            <FilterGroup title="Chip">
              {CHIPS.map((c) => (
                <Chip key={c} active={chip === c} onClick={() => setChip(chip === c ? '' : c)}>
                  {c}
                </Chip>
              ))}
            </FilterGroup>
            <FilterGroup title="Memory">
              {RAMS.map((r) => (
                <Chip key={r} active={ram === String(r)} onClick={() => setRam(ram === String(r) ? '' : String(r))}>
                  {r} GB
                </Chip>
              ))}
            </FilterGroup>
            <FilterGroup title="Time in stock">
              {AGES.map((a) => (
                <Chip
                  key={a.value}
                  active={minDays === a.value}
                  onClick={() => setMinDays(minDays === a.value ? '' : a.value)}
                >
                  {a.label}
                </Chip>
              ))}
            </FilterGroup>
            <button
              type="button"
              onClick={() => setShowFilters(false)}
              className="w-full rounded-xl bg-slate-900 py-3.5 text-sm font-semibold text-white"
            >
              Show {total} unit{total === 1 ? '' : 's'}
            </button>
          </div>
        </div>
      )}

      {/* Record sale sheet */}
      {saleUnit && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 sm:items-center"
          onClick={() => !saleSaving && setSaleUnit(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Record sale"
            onClick={(e) => e.stopPropagation()}
            className="w-full space-y-3.5 rounded-t-3xl bg-white px-5 pb-8 pt-2.5 sm:max-w-md sm:rounded-3xl"
          >
            <div className="mx-auto h-1.5 w-10 rounded-full bg-slate-300 sm:hidden" />
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <h2 className="text-lg font-bold text-slate-900">Record sale</h2>
                <p className="truncate text-xs text-slate-500">
                  {saleUnit.model_family ? buildListingTitle(saleUnit) : 'Specs pending'} · {saleUnit.internal_code}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSaleUnit(null)}
                aria-label="Close"
                className="shrink-0 rounded-lg p-1.5 text-slate-400"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {saleError && (
              <div className="rounded-xl bg-rose-50 px-3 py-2 text-xs text-rose-800">{saleError}</div>
            )}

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

            {(() => {
              const check = checkedPriceFor(saleUnit, Number(soldPrice) || null);
              if (!check?.warning) return null;
              return (
                <div
                  className={`rounded-lg px-2.5 py-1.5 text-xs font-medium ${
                    check.warning === 'too_cheap' ? 'bg-amber-50 text-amber-800' : 'bg-rose-50 text-rose-800'
                  }`}
                >
                  {check.warning === 'too_cheap'
                    ? `This is well below similar machines (around ${formatBDT(check.price)}). Worth double-checking.`
                    : `This is well above similar machines (around ${formatBDT(check.price)}).`}
                </div>
              );
            })()}

            <div className="space-y-1">
              <span className="text-xs font-medium text-slate-600">Where</span>
              <div className="grid grid-cols-3 gap-1.5">
                {SALE_CHANNELS.map(([v, l]) => (
                  <button
                    key={v}
                    type="button"
                    onClick={() => setChannel(v)}
                    className={`rounded-xl py-2 text-xs font-semibold ${
                      channel === v ? 'bg-slate-900 text-white' : 'border border-slate-300 text-slate-700'
                    }`}
                  >
                    {l}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1">
              <span className="text-xs font-medium text-slate-600">Payment</span>
              <div className="grid grid-cols-3 gap-1.5">
                {PAYMENT_METHODS.map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setPaymentMethod(m)}
                    className={`rounded-xl py-2 text-xs font-semibold ${
                      paymentMethod === m ? 'bg-slate-900 text-white' : 'border border-slate-300 text-slate-700'
                    }`}
                  >
                    {m}
                  </button>
                ))}
              </div>
            </div>

            <details className="text-sm">
              <summary className="cursor-pointer text-xs font-medium text-sky-700">
                + Customer details (optional)
              </summary>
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

            <button
              type="button"
              disabled={saleSaving || !soldPrice || Number(soldPrice) <= 0}
              onClick={recordSale}
              className="w-full rounded-xl bg-slate-900 py-3.5 text-sm font-semibold text-white disabled:opacity-50"
            >
              {saleSaving ? 'Saving…' : `Confirm sale · ${formatBDT(Number(soldPrice) || 0)}`}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function FilterGroup({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div>
      <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">{title}</h3>
      <div className="flex flex-wrap gap-2">{children}</div>
    </div>
  );
}

function FilterTag({ label, onClear }: { label: string; onClear: () => void }) {
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-sky-50 py-1 pl-2.5 pr-1 text-xs font-medium text-sky-800">
      {label}
      <button type="button" onClick={onClear} aria-label={`Remove ${label}`} className="rounded-full p-0.5">
        <X className="h-3 w-3" />
      </button>
    </span>
  );
}

/** Cover photo with a laptop placeholder when missing or unloadable */
function Thumb({ src }: { src?: string | null }) {
  const [failed, setFailed] = useState(false);
  return (
    <div className="h-14 w-14 shrink-0 overflow-hidden rounded-xl bg-slate-100">
      {src && !failed ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt="" onError={() => setFailed(true)} className="h-full w-full object-cover" />
      ) : (
        <div className="flex h-full w-full items-center justify-center">
          <Laptop className="h-6 w-6 text-slate-300" />
        </div>
      )}
    </div>
  );
}
