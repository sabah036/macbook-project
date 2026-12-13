'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { ArrowLeft, ChevronDown, ChevronRight, Sparkles } from 'lucide-react';
import { formatBDT } from '@/lib/format/currency';
import { USE_CASES, type UseCase } from '@/lib/recommend/buyer';
import { ConditionBadge } from '@/components/units/ConditionBadge';
import type { ConditionFilter } from '@/lib/units/condition';

type Detail = { key: string; label: string; value: number; weighted: number; relative: number; imputed: boolean };
type Result = {
  rank: number;
  count: number;
  score: number;
  distanceToIdeal: number;
  distanceToWorst: number;
  strengths: string[];
  weaknesses: string[];
  details: Detail[];
  unit: {
    id: string;
    internal_code: string;
    title: string;
    selling_price: number | null;
    discount_price: number | null;
    condition_grade: string | null;
  };
};
type Response = {
  considered: number;
  excluded: number;
  weights: Record<string, number>;
  criteria: { key: string; label: string; type: 'benefit' | 'cost'; weight: number }[];
  results: Result[];
  error?: string;
};

const BUDGETS = [
  { value: null, label: 'Any' },
  { value: 100000, label: '≤ 1 lakh' },
  { value: 150000, label: '≤ 1.5 lakh' },
  { value: 200000, label: '≤ 2 lakh' },
  { value: 300000, label: '≤ 3 lakh' },
];
const FAMILIES = [
  { value: null, label: 'Any' },
  { value: 'MacBook Air', label: 'Air' },
  { value: 'MacBook Pro', label: 'Pro' },
] as const;
const CONDITIONS: { value: ConditionFilter; label: string }[] = [
  { value: 'any', label: 'Any' },
  { value: 'new', label: 'New' },
  { value: 'used', label: 'Pre-owned' },
];
const RAMS = [null, 16, 24, 32];

function Pill({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`shrink-0 rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
        active ? 'bg-slate-900 text-white' : 'border border-slate-200 bg-white text-slate-700'
      }`}
    >
      {children}
    </button>
  );
}

function formatValue(key: string, v: number) {
  if (key === 'price') return formatBDT(v);
  if (key === 'ram_gb') return `${v} GB`;
  if (key === 'storage_gb') return v >= 1024 ? `${v / 1024} TB` : `${v} GB`;
  if (key === 'battery') return `${Math.round(v)}%`;
  if (key === 'display_in') return `${v}"`;
  if (key === 'chip_gen') return `M${v}`;
  if (key === 'condition') return ['', 'Grade C', 'Grade B', 'Grade A', 'Mint', 'Sealed'][Math.round(v)] ?? String(v);
  return String(v);
}

export default function RecommendPage() {
  const [useCase, setUseCase] = useState<UseCase>('everyday');
  const [budget, setBudget] = useState<number | null>(null);
  const [family, setFamily] = useState<'MacBook Air' | 'MacBook Pro' | null>(null);
  const [minRam, setMinRam] = useState<number | null>(null);
  const [condition, setCondition] = useState<ConditionFilter>('any');
  const [data, setData] = useState<Response | null>(null);
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState<string | null>(null);

  const run = useCallback(async () => {
    setLoading(true);
    const res = await fetch('/api/recommend', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ useCase, budget, family, minRam, condition }),
    });
    const json = (await res.json().catch(() => ({ error: 'Could not rank stock' }))) as Response;
    setData(res.ok ? json : { ...json, results: [], considered: 0, excluded: 0, weights: {}, criteria: [] });
    setLoading(false);
  }, [useCase, budget, family, minRam, condition]);

  useEffect(() => {
    void run();
  }, [run]);

  const weighted = (data?.criteria ?? []).filter((c) => c.weight > 0).sort((a, b) => b.weight - a.weight);

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2">
        <Link href="/inventory" aria-label="Back to Stock" className="rounded-lg p-1 text-slate-600">
          <ArrowLeft className="h-5 w-5" />
        </Link>
        <div>
          <h1 className="text-xl font-bold text-slate-900">Buyer match</h1>
          <p className="text-xs text-slate-500">Ranks what&apos;s for sale for this buyer (TOPSIS)</p>
        </div>
      </div>

      <section className="space-y-3 rounded-2xl bg-white p-3 shadow-sm">
        <div>
          <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-500">Buyer uses it for</p>
          <div className="grid grid-cols-2 gap-2">
            {(Object.keys(USE_CASES) as UseCase[]).map((k) => (
              <button
                key={k}
                type="button"
                onClick={() => setUseCase(k)}
                aria-pressed={useCase === k}
                className={`rounded-xl border p-2.5 text-left transition ${
                  useCase === k ? 'border-sky-500 bg-sky-50 ring-1 ring-sky-500' : 'border-slate-200 bg-white'
                }`}
              >
                <span className="block text-sm font-semibold text-slate-900">{USE_CASES[k].label}</span>
                <span className="block text-[11px] leading-snug text-slate-500">{USE_CASES[k].description}</span>
              </button>
            ))}
          </div>
        </div>

        <div>
          <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-500">Budget</p>
          <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
            {BUDGETS.map((b) => (
              <Pill key={b.label} active={budget === b.value} onClick={() => setBudget(b.value)}>
                {b.label}
              </Pill>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap gap-x-4 gap-y-3">
          <div>
            <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-500">Condition</p>
            <div className="flex gap-2">
              {CONDITIONS.map((c) => (
                <Pill key={c.value} active={condition === c.value} onClick={() => setCondition(c.value)}>
                  {c.label}
                </Pill>
              ))}
            </div>
          </div>
          <div>
            <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-500">Model</p>
            <div className="flex gap-2">
              {FAMILIES.map((f) => (
                <Pill key={f.label} active={family === f.value} onClick={() => setFamily(f.value)}>
                  {f.label}
                </Pill>
              ))}
            </div>
          </div>
          <div>
            <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-500">Min memory</p>
            <div className="flex gap-2">
              {RAMS.map((r) => (
                <Pill key={String(r)} active={minRam === r} onClick={() => setMinRam(r)}>
                  {r ? `${r} GB` : 'Any'}
                </Pill>
              ))}
            </div>
          </div>
        </div>

        {weighted.length > 0 && (
          <p className="text-[11px] leading-relaxed text-slate-500">
            <span className="font-semibold text-slate-700">Weights: </span>
            {weighted.map((c) => `${c.label} ${Math.round(c.weight * 100)}%`).join(' · ')}
          </p>
        )}
      </section>

      <div className="flex items-baseline justify-between px-1">
        <h2 className="text-sm font-semibold text-slate-900">Best matches</h2>
        {data && !loading && (
          <span className="text-xs text-slate-500">
            {data.considered} fit · {data.excluded} filtered out
          </span>
        )}
      </div>

      {loading ? (
        <div className="space-y-2">
          {[0, 1, 2].map((i) => (
            <div key={i} className="h-20 animate-pulse rounded-2xl bg-slate-200/70" />
          ))}
        </div>
      ) : data?.error ? (
        <p className="rounded-2xl bg-rose-50 p-4 text-sm text-rose-800">{data.error}</p>
      ) : !data?.results.length ? (
        <div className="rounded-2xl bg-white p-6 text-center shadow-sm">
          <Sparkles className="mx-auto mb-2 h-6 w-6 text-slate-300" />
          <p className="text-sm font-semibold text-slate-800">Nothing for sale fits</p>
          <p className="text-xs text-slate-500">Raise the budget or loosen the model / memory filter.</p>
        </div>
      ) : (
        <ol className="space-y-2">
          {data.results.map((r) => {
            const price = r.unit.discount_price ?? r.unit.selling_price;
            const pct = Math.round(r.score * 100);
            const isOpen = open === r.unit.id;
            return (
              <li key={r.unit.id} className="rounded-2xl bg-white shadow-sm">
                <div className="flex items-start gap-3 p-3">
                  <span
                    className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-sm font-bold ${
                      r.rank === 1 ? 'bg-sky-600 text-white' : 'bg-slate-100 text-slate-700'
                    }`}
                  >
                    {r.rank}
                  </span>
                  <div className="min-w-0 flex-1">
                    <Link href={`/units/${r.unit.id}`} className="flex items-start justify-between gap-2">
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-semibold text-slate-900">{r.unit.title}</span>
                        <span className="flex items-center gap-1.5 text-[11px] text-slate-500">
                          <ConditionBadge grade={r.unit.condition_grade} className="!px-1.5 !py-0 !text-[10px]" />
                          {r.count > 1 ? `${r.count} in stock` : r.unit.internal_code} · {formatBDT(price)}
                        </span>
                      </span>
                      <ChevronRight className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />
                    </Link>
                    <div className="mt-2 flex items-center gap-2">
                      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-100">
                        <div className="h-full rounded-full bg-sky-600" style={{ width: `${pct}%` }} />
                      </div>
                      <span className="w-16 text-right text-xs font-semibold tabular-nums text-slate-800">{pct}% match</span>
                    </div>
                    {(r.strengths.length > 0 || r.weaknesses.length > 0) && (
                      <div className="mt-2 flex flex-wrap gap-1">
                        {r.strengths.map((s) => (
                          <span key={s} className="rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-800">
                            + {s}
                          </span>
                        ))}
                        {r.weaknesses.map((s) => (
                          <span key={s} className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">
                            − {s}
                          </span>
                        ))}
                      </div>
                    )}
                    <button
                      type="button"
                      onClick={() => setOpen(isOpen ? null : r.unit.id)}
                      aria-expanded={isOpen}
                      className="mt-2 inline-flex items-center gap-1 text-[11px] font-semibold text-sky-700"
                    >
                      Why this rank
                      <ChevronDown className={`h-3 w-3 transition ${isOpen ? 'rotate-180' : ''}`} />
                    </button>
                  </div>
                </div>
                {isOpen && (
                  <div className="border-t border-slate-100 px-3 pb-3 pt-2">
                    <table className="w-full text-[11px]">
                      <thead>
                        <tr className="text-left text-slate-500">
                          <th className="py-1 font-medium">Criterion</th>
                          <th className="py-1 font-medium">Value</th>
                          <th className="py-1 text-right font-medium">vs others</th>
                        </tr>
                      </thead>
                      <tbody>
                        {r.details
                          .filter((d) => (data.weights[d.key] ?? 0) > 0)
                          .map((d) => (
                            <tr key={d.key} className="border-t border-slate-50">
                              <td className="py-1 text-slate-700">{d.label}</td>
                              <td className="py-1 tabular-nums text-slate-900">
                                {formatValue(d.key, d.value)}
                                {d.imputed && <span className="text-slate-400"> (unknown, median used)</span>}
                              </td>
                              <td className="py-1">
                                <div className="ml-auto h-1.5 w-16 overflow-hidden rounded-full bg-slate-100">
                                  <div className="h-full rounded-full bg-slate-500" style={{ width: `${Math.round(d.relative * 100)}%` }} />
                                </div>
                              </td>
                            </tr>
                          ))}
                      </tbody>
                    </table>
                    <p className="mt-2 text-[11px] text-slate-500">
                      Distance to ideal {r.distanceToIdeal.toFixed(3)} · to worst {r.distanceToWorst.toFixed(3)} · score = worst ÷ (ideal + worst)
                    </p>
                  </div>
                )}
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
}
