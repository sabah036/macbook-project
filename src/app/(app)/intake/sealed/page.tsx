'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, Check, CheckCircle2, ExternalLink, Loader2, Minus, PackageCheck, Plus, RefreshCw, TrendingUp } from 'lucide-react';
import {
  NEW_MACBOOKS,
  productImage,
  type ChipVariant,
  type NewMacProduct,
} from '@/lib/catalogue/new-macbooks';
import { formatStorageLabel } from '@/lib/listings/template-builder';
import { formatBDT, parseBDT } from '@/lib/format/currency';

const SWATCH: Record<string, string> = {
  'Sky Blue': '#c4d8e6',
  Midnight: '#2e3642',
  Starlight: '#efe3d2',
  Silver: '#e3e4e6',
  'Space Gray': '#7d7e82',
  'Space Black': '#2a2a2c',
};

const GENERATIONS = ['M6', 'M5', 'M4', 'M3'] as const;
type FamilyFilter = 'all' | 'MacBook Air' | 'MacBook Pro';

interface MarketInfo {
  price: number | null;
  low: number | null;
  high: number | null;
  sources: { name: string; url?: string; price?: number | null }[];
  note: string | null;
  fetched_at: string;
}

function ago(iso: string) {
  const mins = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (mins < 2) return 'just now';
  if (mins < 60) return `${mins} min ago`;
  const h = Math.round(mins / 60);
  if (h < 24) return `${h} h ago`;
  const d = Math.round(h / 24);
  return `${d} day${d === 1 ? '' : 's'} ago`;
}

interface Created {
  id: string;
  internal_code: string;
  serial_number: string | null;
}

function variantLabel(v: ChipVariant) {
  return `${v.chip} · ${v.cpu}-core CPU · ${v.gpu}-core GPU`;
}

/** Pick a single option automatically; keep the current pick only if still valid. */
function keepOrAuto<T>(current: T | null, options: T[]): T | null {
  if (current != null && options.includes(current)) return current;
  return options.length === 1 ? options[0] : null;
}

export default function SealedMacBookPage() {
  const [family, setFamily] = useState<FamilyFilter>('all');
  const [product, setProduct] = useState<NewMacProduct | null>(null);
  const [variant, setVariant] = useState<ChipVariant | null>(null);
  const [ram, setRam] = useState<number | null>(null);
  const [storage, setStorage] = useState<number | null>(null);
  const [colour, setColour] = useState<string | null>(null);
  const [price, setPrice] = useState('');
  const [cost, setCost] = useState('');
  const [market, setMarket] = useState('');
  const [marketInfo, setMarketInfo] = useState<MarketInfo | null>(null);
  const [marketBusy, setMarketBusy] = useState(false);
  const [marketError, setMarketError] = useState<string | null>(null);
  const [serials, setSerials] = useState<string[]>(['']);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [created, setCreated] = useState<Created[] | null>(null);

  const list = useMemo(
    () => NEW_MACBOOKS.filter((p) => family === 'all' || p.family === family),
    [family],
  );

  const pickProduct = (p: NewMacProduct) => {
    setProduct(p);
    const v = p.variants.length === 1 ? p.variants[0] : null;
    setVariant(v);
    setRam(v ? keepOrAuto(null, v.ram) : null);
    setStorage(v ? keepOrAuto(null, v.storage) : null);
    setColour(keepOrAuto(colour, p.colours));
    setError(null);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const pickVariant = (v: ChipVariant) => {
    setVariant(v);
    setRam((r) => keepOrAuto(r, v.ram));
    setStorage((s) => keepOrAuto(s, v.storage));
  };

  // Show the last saved market price for this config (no AI call). Looking it up
  // again only happens when the owner taps the button.
  const configQuery =
    product && variant && ram && storage
      ? `productId=${product.id}&variantId=${variant.id}&ram_gb=${ram}&storage_gb=${storage}`
      : null;
  useEffect(() => {
    setMarketInfo(null);
    setMarketError(null);
    setMarket(''); // a different config has a different market price
    if (!configQuery) return;
    let live = true;
    fetch(`/api/market-price?${configQuery}`)
      .then((r) => r.json())
      .then((d) => {
        if (!live || !d.price) return;
        setMarketInfo(d.price);
        if (d.price.price) setMarket(String(d.price.price));
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [configQuery]);

  const fetchMarket = async () => {
    if (!configQuery) return;
    setMarketBusy(true);
    setMarketError(null);
    const res = await fetch('/api/market-price', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(Object.fromEntries(new URLSearchParams(configQuery))),
    });
    const d = await res.json().catch(() => ({}));
    setMarketBusy(false);
    if (!res.ok || !d.price) {
      setMarketError(d.error || 'Could not check the market price.');
      return;
    }
    setMarketInfo(d.price);
    if (d.price.price) setMarket(String(d.price.price));
  };

  const marketValue = market.trim() ? parseBDT(market) : null;
  const priceValue = parseBDT(price);
  const costValue = cost.trim() ? parseBDT(cost) : null;
  const qty = serials.length;
  const ready = Boolean(
    product && variant && ram && storage && colour && priceValue && (!cost.trim() || costValue) && (!market.trim() || marketValue),
  );
  const missing = !product
    ? 'Pick a model'
    : !variant
      ? 'Pick a chip'
      : !ram
        ? 'Pick memory'
        : !storage
          ? 'Pick storage'
          : !colour
            ? 'Pick a colour'
            : !priceValue
              ? 'Enter the selling price'
              : cost.trim() && !costValue
                ? 'Cost price is not a number'
                : null;

  const setQty = (n: number) =>
    setSerials((s) => (n > s.length ? [...s, ...Array(n - s.length).fill('')] : s.slice(0, Math.max(1, n))));

  const submit = async () => {
    if (!ready || !product || !variant) return;
    setSaving(true);
    setError(null);
    const res = await fetch('/api/units/sealed', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        productId: product.id,
        variantId: variant.id,
        ram_gb: ram,
        storage_gb: storage,
        colour,
        selling_price: priceValue,
        cost_price: costValue,
        market_price: marketValue,
        serials: serials.map((s) => s.trim() || null),
      }),
    });
    const data = await res.json().catch(() => ({}));
    setSaving(false);
    if (!res.ok) {
      setError(data.error || 'Could not save. Try again.');
      if (data.created?.length) setCreated(data.created);
      return;
    }
    setCreated(data.created);
    window.scrollTo({ top: 0 });
  };

  const resetForAnother = () => {
    setCreated(null);
    setSerials(['']);
  };

  // ── Done ────────────────────────────────────────────────────────────
  if (created && product && variant) {
    return (
      <div className="space-y-5">
        <div className="space-y-3 rounded-2xl bg-white p-5 text-center shadow-sm">
          <CheckCircle2 className="mx-auto h-10 w-10 text-emerald-600" />
          <div>
            <h1 className="text-lg font-bold text-slate-900">
              {created.length === 1 ? 'Listed for sale' : `${created.length} MacBooks listed for sale`}
            </h1>
            <p className="text-sm text-slate-600">
              {product.name} · {variant.chip} · {ram} GB · {formatStorageLabel(storage)} · {colour}
            </p>
          </div>
          {error && <p className="text-sm text-rose-700">{error}</p>}
          <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200 text-left">
            {created.map((c) => (
              <li key={c.id}>
                <Link href={`/units/${c.id}`} className="flex items-center justify-between px-3 py-2.5 text-sm">
                  <span className="font-mono font-semibold text-slate-900">{c.internal_code}</span>
                  <span className="font-mono text-xs text-slate-500">{c.serial_number ?? 'no serial'}</span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={resetForAnother}
            className="rounded-xl border border-slate-300 bg-white px-3 py-3 text-sm font-semibold text-slate-800"
          >
            Add more of this
          </button>
          <Link
            href="/inventory"
            className="rounded-xl bg-slate-900 px-3 py-3 text-center text-sm font-semibold text-white"
          >
            Go to Stock
          </Link>
        </div>
        <button
          type="button"
          onClick={() => {
            setCreated(null);
            setProduct(null);
            setVariant(null);
            setRam(null);
            setStorage(null);
            setPrice('');
            setCost('');
            setSerials(['']);
          }}
          className="w-full text-sm font-medium text-sky-700"
        >
          Add a different model
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-5 pb-28">
      <div className="flex items-start gap-3">
        <Link href="/intake" aria-label="Back" className="mt-1 rounded-lg p-1 text-slate-500">
          <ArrowLeft className="h-5 w-5" />
        </Link>
        <div>
          <h1 className="text-2xl font-bold text-slate-900">New sealed MacBook</h1>
          <p className="text-sm text-slate-600">
            Pick the exact model. Apple&apos;s photo is added for you and it goes straight to For sale.
          </p>
        </div>
      </div>

      {/* ── 1. Model ─────────────────────────────────────────────────── */}
      {!product ? (
        <section className="space-y-3">
          <div className="flex gap-2">
            {(['all', 'MacBook Air', 'MacBook Pro'] as FamilyFilter[]).map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => setFamily(f)}
                className={`rounded-full px-3.5 py-1.5 text-sm font-medium ${
                  family === f ? 'bg-slate-900 text-white' : 'border border-slate-300 bg-white text-slate-700'
                }`}
              >
                {f === 'all' ? 'All' : f.replace('MacBook ', '')}
              </button>
            ))}
          </div>
          {GENERATIONS.map((g) => {
            const items = list.filter((p) => p.generation === g);
            if (!items.length) return null;
            return (
              <div key={g} className="space-y-2">
                <h2 className="text-xs font-semibold uppercase tracking-wide text-slate-500">{g} chip</h2>
                <div className="overflow-hidden rounded-2xl bg-white shadow-sm">
                  {items.map((p, i) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => pickProduct(p)}
                      className={`flex w-full items-center gap-3 px-3 py-2.5 text-left active:bg-slate-50 ${
                        i > 0 ? 'border-t border-slate-100' : ''
                      }`}
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={productImage(p)} alt="" className="h-12 w-14 shrink-0 object-contain" />
                      <span className="min-w-0 flex-1">
                        <span className="block text-sm font-semibold text-slate-900">{p.name}</span>
                        <span className="block text-xs text-slate-500">
                          {p.year} · {p.variants.length === 1 ? '1 chip option' : `${p.variants.length} chip options`} ·{' '}
                          {p.colours.length} colours
                        </span>
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            );
          })}
        </section>
      ) : (
        <>
          {/* Selected model with live image */}
          <section className="overflow-hidden rounded-2xl bg-white shadow-sm">
            <div className="bg-slate-50 px-6 py-3">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={productImage(product, colour ?? undefined)}
                alt={`${product.name} in ${colour ?? product.colours[0]}`}
                className="mx-auto h-40 w-auto object-contain"
              />
            </div>
            <div className="flex items-center justify-between gap-2 px-4 py-3">
              <div className="min-w-0">
                <div className="font-semibold text-slate-900">{product.name}</div>
                <div className="text-xs text-slate-500">
                  {product.year}
                  {colour ? ` · ${colour}` : ''}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setProduct(null)}
                className="shrink-0 text-sm font-medium text-sky-700"
              >
                Change
              </button>
            </div>
          </section>

          {/* ── 2. Chip ─────────────────────────────────────────────── */}
          <Step n={1} title="Chip" done={Boolean(variant)}>
            <div className="space-y-2">
              {product.variants.map((v) => (
                <Choice key={v.id} selected={variant?.id === v.id} onClick={() => pickVariant(v)}>
                  <span className="text-sm font-medium">{variantLabel(v)}</span>
                  <span className="block text-xs opacity-70">{v.charger_w}W charger in box</span>
                </Choice>
              ))}
            </div>
          </Step>

          {/* ── 3. Memory + storage ────────────────────────────────── */}
          <>
              <Step n={2} title="Memory" done={Boolean(ram)}>
                <Pills
                  options={variant?.ram ?? []}
                  value={ram}
                  onChange={setRam}
                  label={(n) => `${n} GB`}
                />
              </Step>
              <Step n={3} title="Storage" done={Boolean(storage)}>
                <Pills
                  options={variant?.storage ?? []}
                  value={storage}
                  onChange={setStorage}
                  label={(n) => formatStorageLabel(n)}
                />
              </Step>
            </>

          {/* ── 5. Colour ──────────────────────────────────────────── */}
          <Step n={4} title="Colour" done={Boolean(colour)}>
            <div className="flex flex-wrap gap-3">
              {product.colours.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setColour(c)}
                  aria-pressed={colour === c}
                  className="flex w-[4.5rem] flex-col items-center gap-1.5"
                >
                  <span
                    className={`flex h-10 w-10 items-center justify-center rounded-full border ${
                      colour === c ? 'ring-2 ring-sky-600 ring-offset-2' : 'border-slate-300'
                    }`}
                    style={{ backgroundColor: SWATCH[c] ?? '#ddd' }}
                  >
                    {colour === c && (
                      <Check
                        className={`h-4 w-4 ${['Midnight', 'Space Black', 'Space Gray'].includes(c) ? 'text-white' : 'text-slate-800'}`}
                      />
                    )}
                  </span>
                  <span className="text-center text-xs leading-tight text-slate-700">{c}</span>
                </button>
              ))}
            </div>
          </Step>

          {/* ── 6. Price, quantity, serials ────────────────────────── */}
          <Step n={5} title="Prices & quantity" done={Boolean(priceValue)}>
            <div className="space-y-4">
              {/* Market price: saved value shows for free; the AI lookup runs only on tap */}
              <div className="space-y-2 rounded-xl bg-slate-50 p-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-900">
                    <TrendingUp className="h-4 w-4 text-sky-600" /> Market price
                  </span>
                  <button
                    type="button"
                    onClick={fetchMarket}
                    disabled={!configQuery || marketBusy}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-sky-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-sky-700 disabled:border-slate-200 disabled:text-slate-400"
                  >
                    {marketBusy ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <RefreshCw className="h-3.5 w-3.5" />
                    )}
                    {marketBusy ? 'Checking shops…' : marketInfo ? 'Refetch' : 'Check market price'}
                  </button>
                </div>
                {!configQuery && <p className="text-xs text-slate-500">Pick chip, memory and storage first.</p>}
                {marketInfo && (
                  <div className="space-y-1 text-xs text-slate-600">
                    <div>
                      {marketInfo.low && marketInfo.high && marketInfo.low !== marketInfo.high
                        ? `Shops: ${formatBDT(marketInfo.low)} – ${formatBDT(marketInfo.high)}`
                        : marketInfo.price
                          ? `Shops: about ${formatBDT(marketInfo.price)}`
                          : 'No shop price found'}
                      {' · '}checked {ago(marketInfo.fetched_at)}
                    </div>
                    {marketInfo.note && <div className="text-slate-500">{marketInfo.note}</div>}
                    {marketInfo.sources.length > 0 && (
                      <ul className="space-y-0.5">
                        {marketInfo.sources.slice(0, 4).map((src, i) => (
                          <li key={i} className="flex items-center justify-between gap-2">
                            {src.url ? (
                              <a href={src.url} target="_blank" rel="noreferrer" className="inline-flex min-w-0 items-center gap-1 truncate text-sky-700">
                                {src.name} <ExternalLink className="h-3 w-3 shrink-0" />
                              </a>
                            ) : (
                              <span className="truncate">{src.name}</span>
                            )}
                            {src.price ? <span className="shrink-0 tabular-nums">{formatBDT(src.price)}</span> : null}
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                )}
                {marketError && <p className="text-xs text-rose-700">{marketError}</p>}
                <MoneyField label="Market price (from shops, or type it)" value={market} onChange={setMarket} parsed={marketValue} />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <MoneyField label="Selling price" value={price} onChange={setPrice} parsed={priceValue} required />
                <MoneyField label="Wholesale cost" value={cost} onChange={setCost} parsed={costValue} />
              </div>
              {marketValue && !priceValue && (
                <button
                  type="button"
                  onClick={() => setPrice(String(marketValue))}
                  className="text-xs font-semibold text-sky-700"
                >
                  Use market price {formatBDT(marketValue)} as selling price
                </button>
              )}
              {(priceValue && (costValue || marketValue)) ? (
                <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs">
                  {costValue ? (
                    <span className={priceValue - costValue >= 0 ? 'text-emerald-700' : 'font-semibold text-rose-700'}>
                      Profit {formatBDT(priceValue - costValue)} per MacBook
                    </span>
                  ) : null}
                  {marketValue ? (
                    <span className="text-slate-600">
                      {priceValue === marketValue
                        ? 'Same as market'
                        : priceValue < marketValue
                          ? `${formatBDT(marketValue - priceValue)} below market`
                          : `${formatBDT(priceValue - marketValue)} above market`}
                    </span>
                  ) : null}
                </div>
              ) : null}

              <div className="flex items-center justify-between">
                <span className="text-sm font-medium text-slate-800">How many?</span>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    aria-label="One fewer"
                    onClick={() => setQty(qty - 1)}
                    disabled={qty <= 1}
                    className="rounded-lg border border-slate-300 p-2 disabled:opacity-40"
                  >
                    <Minus className="h-4 w-4" />
                  </button>
                  <span className="w-6 text-center text-lg font-semibold tabular-nums">{qty}</span>
                  <button
                    type="button"
                    aria-label="One more"
                    onClick={() => setQty(qty + 1)}
                    disabled={qty >= 20}
                    className="rounded-lg border border-slate-300 p-2 disabled:opacity-40"
                  >
                    <Plus className="h-4 w-4" />
                  </button>
                </div>
              </div>

              <div className="space-y-2">
                <div className="text-sm font-medium text-slate-800">
                  Serial number{qty > 1 ? 's' : ''}{' '}
                  <span className="font-normal text-slate-500">(on the box label, optional)</span>
                </div>
                {serials.map((s, i) => (
                  <input
                    key={i}
                    value={s}
                    onChange={(e) =>
                      setSerials((all) => all.map((x, j) => (j === i ? e.target.value.toUpperCase() : x)))
                    }
                    placeholder={qty > 1 ? `MacBook ${i + 1} serial` : 'e.g. F9R6DYX1VH'}
                    autoCapitalize="characters"
                    autoCorrect="off"
                    spellCheck={false}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2.5 font-mono text-sm uppercase"
                  />
                ))}
                <p className="text-xs text-slate-500">
                  With a serial you can ask the Assistant &ldquo;is F9R6… sold?&rdquo; later.
                </p>
              </div>
            </div>
          </Step>

          {error && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">{error}</div>
          )}

          {/* Sticky action above the tab bar */}
          <div className="fixed inset-x-0 bottom-[4.5rem] z-20 px-4 md:bottom-4">
            <div className="mx-auto max-w-xl">
              <button
                type="button"
                onClick={submit}
                disabled={!ready || saving}
                className="flex w-full items-center justify-center gap-2 rounded-2xl bg-sky-600 px-4 py-3.5 text-base font-semibold text-white shadow-lg shadow-sky-600/25 disabled:bg-slate-300 disabled:text-slate-600 disabled:shadow-none"
              >
                <PackageCheck className="h-5 w-5" />
                {saving
                  ? 'Listing…'
                  : missing
                    ? missing
                    : `List ${qty > 1 ? `${qty} ` : ''}for sale · ${formatBDT(priceValue)}${qty > 1 ? ' each' : ''}`}
              </button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

function Step({
  n,
  title,
  done,
  children,
}: {
  n: number;
  title: string;
  done: boolean;
  children: React.ReactNode;
}) {
  return (
    <section className="space-y-3 rounded-2xl bg-white p-4 shadow-sm">
      <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-900">
        <span
          className={`flex h-5 w-5 items-center justify-center rounded-full text-[11px] font-bold ${
            done ? 'bg-emerald-600 text-white' : 'bg-slate-200 text-slate-600'
          }`}
        >
          {done ? <Check className="h-3 w-3" /> : n}
        </span>
        {title}
      </h2>
      {children}
    </section>
  );
}

function Choice({
  selected,
  onClick,
  children,
}: {
  selected: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={selected}
      className={`w-full rounded-xl border px-3 py-2.5 text-left ${
        selected ? 'border-sky-600 bg-sky-50 text-sky-900 ring-1 ring-sky-600' : 'border-slate-300 text-slate-800'
      }`}
    >
      {children}
    </button>
  );
}

function Pills({
  options,
  value,
  onChange,
  label,
}: {
  options: number[];
  value: number | null;
  onChange: (n: number) => void;
  label: (n: number) => string;
}) {
  return (
    <div className="flex flex-wrap gap-2">
      {options.length === 0 && <span className="text-sm text-slate-500">Pick a chip first</span>}
      {options.map((o) => (
        <button
          key={o}
          type="button"
          onClick={() => onChange(o)}
          aria-pressed={value === o}
          className={`min-w-[4.5rem] rounded-xl border px-3 py-2 text-sm font-medium ${
            value === o ? 'border-sky-600 bg-sky-50 text-sky-900 ring-1 ring-sky-600' : 'border-slate-300 text-slate-800'
          }`}
        >
          {label(o)}
        </button>
      ))}
    </div>
  );
}

function MoneyField({
  label,
  value,
  onChange,
  parsed,
  required,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  parsed: number | null;
  required?: boolean;
}) {
  const invalid = value.trim() !== '' && !parsed;
  return (
    <label className="block space-y-1">
      <span className="text-xs font-medium text-slate-600">{label}</span>
      <div className="relative">
        <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-slate-500">৳</span>
        <input
          value={value}
          onChange={(e) => onChange(e.target.value)}
          inputMode="decimal"
          placeholder={required ? '1,20,000 or 120k' : '—'}
          className={`w-full rounded-xl border py-2.5 pl-7 pr-2 text-sm ${invalid ? 'border-rose-400' : 'border-slate-300'}`}
        />
      </div>
      <span className={`block text-[11px] ${invalid ? 'text-rose-600' : 'text-slate-500'}`}>
        {invalid ? 'Not a price' : parsed ? formatBDT(parsed) : ' '}
      </span>
    </label>
  );
}
