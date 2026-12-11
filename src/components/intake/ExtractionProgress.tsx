'use client';

import { useEffect, useState } from 'react';
import { AlertCircle, AlertTriangle, CheckCircle2, Loader2, Sparkles, X, XCircle } from 'lucide-react';
import { formatStorageLabel } from '@/lib/listings/template-builder';
import type { ExtractionRun, UnitRecord } from '@/types/inventory';

/** Typical time for one vision extraction; the bar is an estimate, held at 95% until done. */
const EXPECTED_SECONDS = 60;

type FieldKey =
  | 'model_family'
  | 'display_in'
  | 'release_label'
  | 'chip'
  | 'ram_gb'
  | 'storage_gb'
  | 'serial_number'
  | 'macos_version'
  | 'warranty_status'
  | 'cycle_count'
  | 'battery_condition'
  | 'max_capacity_pct'
  | 'charger_w';

const FIELDS: { key: FieldKey; label: string; group: 'mac' | 'battery'; format?: (v: unknown) => string }[] = [
  { key: 'model_family', group: 'mac', label: 'Model' },
  { key: 'display_in', group: 'mac', label: 'Screen size', format: (v) => `${v}"` },
  { key: 'release_label', group: 'mac', label: 'Year / release' },
  { key: 'chip', group: 'mac', label: 'Chip' },
  { key: 'ram_gb', group: 'mac', label: 'Memory', format: (v) => `${v} GB` },
  { key: 'storage_gb', group: 'mac', label: 'Storage', format: (v) => formatStorageLabel(Number(v)) },
  { key: 'serial_number', group: 'mac', label: 'Serial number' },
  { key: 'macos_version', group: 'mac', label: 'macOS' },
  { key: 'warranty_status', group: 'mac', label: 'Warranty', format: (v) => String(v).replace(/_/g, ' ') },
  { key: 'cycle_count', group: 'battery', label: 'Battery cycles' },
  { key: 'battery_condition', group: 'battery', label: 'Battery condition', format: (v) => String(v).replace(/_/g, ' ') },
  { key: 'max_capacity_pct', group: 'battery', label: 'Battery health', format: (v) => `${v}%` },
  { key: 'charger_w', group: 'battery', label: 'Charger', format: (v) => (Number(v) > 0 ? `${v} W` : 'Not included') },
];

function isEmpty(v: unknown) {
  // 'unknown' is the default for enums like warranty_status, so it counts as not found
  return v === null || v === undefined || v === '' || v === 'unknown';
}

export function ExtractionProgress({
  run,
  unit,
  startedAt,
  onReview,
  onRetry,
  onRetake,
  onKeepShooting,
  onClose,
}: {
  run: ExtractionRun | undefined;
  unit: UnitRecord;
  startedAt: number;
  onReview: () => void;
  onRetry: () => void;
  onRetake: () => void;
  onKeepShooting: () => void;
  onClose: () => void;
}) {
  const running = !run || run.status === 'queued' || run.status === 'processing';
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (!running) return;
    const t = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(t);
  }, [running]);

  // Finished runs show how long they took, not time since they started
  const elapsed =
    !running && run?.completed_at
      ? Math.max(0, (Date.parse(run.completed_at) - Date.parse(run.created_at)) / 1000)
      : Math.max(0, (now - startedAt) / 1000);
  const pct = running ? Math.min(95, (elapsed / EXPECTED_SECONDS) * 100) : 100;
  const secondsLeft = Math.max(0, Math.ceil(EXPECTED_SECONDS - elapsed));

  const flagged = new Set(run?.flagged_fields ?? []);
  const warnings = ((run?.validated_json as { warnings?: string[] } | null)?.warnings ?? []).filter(Boolean);
  const values = unit as unknown as Record<FieldKey, unknown>;

  const rows = FIELDS.map((f) => {
    const v = values[f.key];
    const missing = isEmpty(v);
    return {
      ...f,
      missing,
      check: !missing && flagged.has(f.key),
      display: missing ? '' : f.format ? f.format(v) : String(v),
    };
  });
  const foundCount = rows.filter((r) => !r.missing).length;
  const missingRows = rows.filter((r) => r.missing);

  const failed = run?.status === 'failed';
  const title = running
    ? 'Reading spec screens…'
    : failed
      ? "We couldn't read the photos"
      : 'Did we read this Mac correctly?';
  const subtitle = running
    ? secondsLeft > 0
      ? `About ${secondsLeft}s left — you can close this and keep shooting product photos.`
      : 'Taking a little longer than usual…'
    : failed
      ? 'Try again, retake the photos, or fill the details in by hand.'
      : missingRows.length > 0
        ? `Found ${foundCount} of ${rows.length}. ${missingRows.length} not found — you'll pick ${missingRows.length === 1 ? 'it' : 'them'} on the review screen.`
        : `All ${rows.length} details found. Check anything marked “check”.`;

  const group = (g: 'mac' | 'battery') => rows.filter((r) => r.group === g);

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/60 sm:items-center"
      role="dialog"
      aria-modal="true"
      aria-labelledby="extraction-title"
    >
      <div className="flex max-h-[92vh] w-full flex-col rounded-t-3xl bg-slate-50 shadow-xl sm:max-w-md sm:rounded-3xl">
        {/* Sheet handle + header */}
        <div className="px-5 pt-2.5">
          <div className="mx-auto mb-3 h-1.5 w-10 rounded-full bg-slate-300 sm:hidden" />
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 id="extraction-title" className="flex items-center gap-2 text-lg font-bold text-slate-900">
                {running && <Sparkles className="h-5 w-5 text-sky-600" />}
                {title}
              </h2>
              <p className="mt-1 text-xs text-slate-600">{subtitle}</p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="rounded-full bg-slate-200/70 p-1.5 text-slate-600"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="mt-3 space-y-1">
            <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200">
              <div
                className={`h-full rounded-full transition-[width] duration-500 ${
                  failed ? 'bg-rose-500' : running ? 'bg-sky-500' : 'bg-emerald-500'
                }`}
                style={{ width: `${pct}%` }}
              />
            </div>
            <div className="flex justify-between text-[11px] text-slate-500">
              <span>{running ? `${Math.round(pct)}%` : failed ? 'Failed' : 'Done'}</span>
              <span>{Math.floor(elapsed)}s</span>
            </div>
          </div>
        </div>

        <div className="flex-1 space-y-3 overflow-y-auto px-5 py-3">
          {failed && (
            <div className="flex gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-900">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span className="break-words">{run?.error_message || 'Unknown error'}</span>
            </div>
          )}

          {(['mac', 'battery'] as const).map((g) => (
            <section key={g}>
              <h3 className="mb-1.5 px-1 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                {g === 'mac' ? 'This Mac' : 'Battery & charger'}
              </h3>
              <ul className="divide-y divide-slate-100 overflow-hidden rounded-2xl bg-white">
                {group(g).map((r) => (
                  <li key={r.key} className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-sm">
                    <span className="flex items-center gap-2 text-slate-600">
                      {running ? (
                        <Loader2 className="h-4 w-4 animate-spin text-sky-500" />
                      ) : r.missing ? (
                        <XCircle className="h-4 w-4 text-rose-500" />
                      ) : r.check ? (
                        <AlertTriangle className="h-4 w-4 text-amber-500" />
                      ) : (
                        <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                      )}
                      {r.label}
                    </span>
                    <span
                      className={`text-right text-sm ${
                        running
                          ? 'text-slate-300'
                          : r.missing
                            ? 'text-rose-600'
                            : r.check
                              ? 'font-medium text-amber-700'
                              : 'font-semibold text-slate-900'
                      }`}
                    >
                      {running ? '•••' : r.missing ? 'Not found' : r.check ? `${r.display} · check` : r.display}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          ))}

          {!running && warnings.length > 0 && (
            <div className="space-y-1 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
              {warnings.map((w) => (
                <p key={w}>• {w}</p>
              ))}
            </div>
          )}
        </div>

        {/* Primary + secondary actions (Lloyds "Yes, this is right / No, try again" on Mobbin) */}
        <div className="space-y-2 border-t border-slate-200 bg-white px-5 pb-6 pt-3 sm:rounded-b-3xl">
          {running ? (
            <button
              type="button"
              onClick={onKeepShooting}
              className="w-full rounded-xl bg-slate-900 py-3.5 text-sm font-semibold text-white"
            >
              Take product photos while AI works
            </button>
          ) : (
            <>
              <button
                type="button"
                onClick={failed ? onRetry : onReview}
                className="w-full rounded-xl bg-slate-900 py-3.5 text-sm font-semibold text-white active:scale-[0.99]"
              >
                {failed ? 'Try again' : missingRows.length > 0 ? 'Looks right — fill the rest' : 'Looks right — continue'}
              </button>
              <button
                type="button"
                onClick={failed ? onReview : onRetake}
                className="w-full rounded-xl border border-slate-300 bg-white py-3.5 text-sm font-semibold text-slate-800"
              >
                {failed ? 'Fill in by hand' : 'Something’s wrong — retake photos'}
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
