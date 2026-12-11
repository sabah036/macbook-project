'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { Boxes, Camera, ChevronRight, Laptop, PackageCheck } from 'lucide-react';

interface Supplier {
  id: string;
  name: string;
}

interface Batch {
  id: string;
  batch_code: string;
  received_at: string;
  unit_count: number;
  notes: string | null;
  supplier?: Supplier | null;
}

interface DraftUnit {
  id: string;
  internal_code: string;
  model_family: string | null;
  chip: string | null;
  status: string;
  created_at: string;
  unit_photos?: { kind: string; display_path: string | null; is_cover: boolean }[];
}

/** What's left to do on a draft, so the list says where you stopped */
function draftProgress(d: DraftUnit) {
  const photos = d.unit_photos ?? [];
  const specs = ['about_screen', 'power_screen'].filter((k) => photos.some((p) => p.kind === k)).length;
  const products = photos.filter((p) => p.kind === 'product').length;
  const done = (specs === 2 ? 1 : 0) + (products >= 4 ? 1 : 0) + (d.model_family ? 1 : 0);
  const next =
    specs < 2
      ? `Next: spec photos (${specs}/2)`
      : products < 4
        ? `Next: product photos (${products}/4)`
        : 'Next: review & publish';
  return { done, next, cover: photos.find((p) => p.is_cover) ?? photos.find((p) => p.kind === 'product') };
}

export default function IntakeStartPage() {
  const [batches, setBatches] = useState<Batch[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [drafts, setDrafts] = useState<DraftUnit[]>([]);
  const [selectedBatchId, setSelectedBatchId] = useState<string>('');
  const [newSupplierId, setNewSupplierId] = useState<string>('');
  const [batchNotes, setBatchNotes] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [showBatch, setShowBatch] = useState(false);

  useEffect(() => {
    Promise.all([
      fetch('/api/intake/batches').then((r) => r.json()),
      fetch('/api/inventory?status=draft,ready&limit=20').then((r) => r.json()),
    ])
      .then(([batchRes, invRes]) => {
        if (batchRes.batches) {
          setBatches(batchRes.batches);
        }
        if (batchRes.suppliers) {
          setSuppliers(batchRes.suppliers);
          if (batchRes.suppliers[0]) setNewSupplierId(batchRes.suppliers[0].id);
        }
        if (invRes.units) setDrafts(invRes.units);
      })
      .catch(() => setError('Could not connect to local API. Check Supabase setup.'));
  }, []);

  const handleCreateBatch = async () => {
    setError(null);
    const res = await fetch('/api/intake/batches', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ supplier_id: newSupplierId || null, notes: batchNotes }),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error || 'Failed to create batch');
      return;
    }
    setBatches((prev) => [data.batch, ...prev]);
    setSelectedBatchId(data.batch.id);
    setBatchNotes('');
  };

  const selectedBatch = batches.find((b) => b.id === selectedBatchId);

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Intake</h1>
        <p className="text-sm text-slate-600">
          Nothing is saved until you take the first photo (used) or tap List for sale (new).
        </p>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
          {error}
        </div>
      )}

      {/* One obvious primary action */}
      <div className="space-y-3 rounded-2xl bg-white p-4 shadow-sm">
        {/* Two equal entry points: used (camera) and brand-new sealed (pick from list) */}
        <div className="grid grid-cols-2 gap-3">
          <Link
            href={`/intake/new${selectedBatchId ? `?batch=${selectedBatchId}` : ''}`}
            className="flex flex-col items-center gap-1.5 rounded-2xl bg-sky-600 px-3 py-4 text-center text-white shadow-lg shadow-sky-600/25 active:scale-[0.98]"
          >
            <Camera className="h-6 w-6" />
            <span className="text-base font-semibold leading-tight">Used MacBook</span>
            <span className="text-xs leading-tight text-sky-100">Take photos, AI reads specs</span>
          </Link>
          <Link
            href="/intake/sealed"
            className="flex flex-col items-center gap-1.5 rounded-2xl bg-emerald-600 px-3 py-4 text-center text-white shadow-lg shadow-emerald-600/25 active:scale-[0.98]"
          >
            <PackageCheck className="h-6 w-6" />
            <span className="text-base font-semibold leading-tight">New (sealed)</span>
            <span className="text-xs leading-tight text-emerald-50">Pick from list, no photos</span>
          </Link>
        </div>

        <div className="flex items-center justify-between gap-2 text-sm">
          <button
            type="button"
            onClick={() => setShowBatch((v) => !v)}
            className="inline-flex min-w-0 items-center gap-1.5 text-slate-600"
          >
            <Boxes className="h-4 w-4 shrink-0 text-slate-400" />
            <span className="truncate">
              {selectedBatch
                ? `${selectedBatch.supplier?.name || 'Supplier'} · ${selectedBatch.batch_code}`
                : 'Walk-in (no supplier batch)'}
            </span>
            <span className="shrink-0 font-medium text-sky-700">Change</span>
          </button>
        </div>

        {showBatch && (
          <div className="space-y-3 border-t border-slate-100 pt-3">
            <label className="block space-y-1">
              <span className="text-xs font-medium text-slate-600">Supplier delivery</span>
              <select
                value={selectedBatchId}
                onChange={(e) => setSelectedBatchId(e.target.value)}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm"
              >
                <option value="">Walk-in (no supplier batch)</option>
                {batches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.supplier?.name || 'Unknown supplier'} · {b.batch_code} ({b.unit_count})
                  </option>
                ))}
              </select>
            </label>
            <details>
              <summary className="cursor-pointer text-xs font-medium text-sky-700">+ New supplier delivery</summary>
              <div className="mt-2 space-y-2">
                <select
                  value={newSupplierId}
                  onChange={(e) => setNewSupplierId(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                >
                  {suppliers.map((sp) => (
                    <option key={sp.id} value={sp.id}>
                      {sp.name}
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  placeholder="Notes, e.g. 12 MacBooks"
                  value={batchNotes}
                  onChange={(e) => setBatchNotes(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
                <button
                  type="button"
                  onClick={handleCreateBatch}
                  className="rounded-xl bg-slate-900 px-3 py-2 text-xs font-semibold text-white"
                >
                  Create delivery
                </button>
              </div>
            </details>
          </div>
        )}
      </div>

      {/* Resume Drafts (NFR-2) */}
      {drafts.length > 0 && (
        <section className="space-y-2">
          <h2 className="px-1 text-xs font-semibold uppercase tracking-wide text-slate-500">
            In progress (not published yet)
          </h2>
          <ul className="divide-y divide-slate-100 overflow-hidden rounded-2xl bg-white shadow-sm">
            {drafts.map((d) => {
              const prog = draftProgress(d);
              return (
                <li key={d.id}>
                  <Link href={`/intake/${d.id}`} className="flex items-center gap-3 p-3 active:bg-slate-50">
                    <div className="h-12 w-12 shrink-0 overflow-hidden rounded-xl bg-slate-100">
                      {prog.cover?.display_path ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={prog.cover.display_path} alt="" className="h-full w-full object-cover" />
                      ) : (
                        <div className="flex h-full w-full items-center justify-center">
                          <Laptop className="h-5 w-5 text-slate-300" />
                        </div>
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-sm font-semibold text-slate-900">{d.internal_code}</span>
                        <span className="truncate text-xs text-slate-500">
                          {d.model_family ? `${d.model_family} ${d.chip || ''}` : 'Specs pending'}
                        </span>
                      </div>
                      <div className="mt-1 flex items-center gap-2">
                        <div className="flex gap-0.5" aria-label={`${prog.done} of 3 steps done`}>
                          {[0, 1, 2].map((i) => (
                            <span
                              key={i}
                              className={`h-1.5 w-5 rounded-full ${i < prog.done ? 'bg-emerald-500' : 'bg-slate-200'}`}
                            />
                          ))}
                        </div>
                        <span className="truncate text-[11px] text-slate-500">{prog.next}</span>
                      </div>
                    </div>
                    <ChevronRight className="h-4 w-4 shrink-0 text-slate-300" />
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </div>
  );
}
