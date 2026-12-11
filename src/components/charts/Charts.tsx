'use client';

/**
 * Small, dependency-free charts for the dashboard.
 * Marks: bars <= 24px, 4px rounded data-end, square at the baseline,
 * 2px gaps between touching fills, values in text colours (never series colour).
 * Every mark has a hover/tap/focus tooltip and an accessible label.
 */
import { useState } from 'react';

export const SERIES = ['#257de0', '#f47230', '#00b894'] as const; // validated categorical slots 1–3

type Tip = { x: number; y: number; lines: string[] } | null;

function Tooltip({ tip }: { tip: Tip }) {
  if (!tip) return null;
  return (
    <div
      role="tooltip"
      className="pointer-events-none absolute z-20 -translate-x-1/2 -translate-y-full whitespace-nowrap rounded-lg bg-slate-900 px-2.5 py-1.5 text-[11px] leading-4 text-white shadow-lg"
      style={{ left: tip.x, top: tip.y - 6 }}
    >
      {tip.lines.map((l, i) => (
        <div key={i} className={i === 0 ? 'font-semibold' : 'text-slate-300'}>
          {l}
        </div>
      ))}
    </div>
  );
}

/** Where a tooltip should sit for a mark, relative to the chart box */
function anchor(e: React.SyntheticEvent<HTMLElement>, box: HTMLElement | null) {
  const r = e.currentTarget.getBoundingClientRect();
  const b = box?.getBoundingClientRect();
  if (!b) return { x: 0, y: 0 };
  const x = Math.min(Math.max(r.left + r.width / 2 - b.left, 60), b.width - 60);
  return { x, y: r.top - b.top };
}

/** Axis top just above the data: 1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10 × 10ⁿ */
function niceMax(v: number) {
  if (v <= 0) return 1;
  const p = 10 ** Math.floor(Math.log10(v));
  const n = v / p;
  const step = [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].find((s) => n <= s) ?? 10;
  return step * p;
}

/* ------------------------------------------------------------------ */
/* Column chart: one series over time                                  */
/* ------------------------------------------------------------------ */
export function ColumnChart({
  data,
  format,
  tooltip,
  height = 150,
  emptyText = 'No sales in this period',
}: {
  data: { key: string; label: string; value: number }[];
  format: (v: number) => string;
  tooltip: (i: number) => string[];
  height?: number;
  emptyText?: string;
}) {
  const [tip, setTip] = useState<Tip>(null);
  const [box, setBox] = useState<HTMLDivElement | null>(null);
  const max = niceMax(Math.max(...data.map((d) => d.value), 0));
  const allZero = data.every((d) => d.value === 0);
  const peak = data.reduce((best, d, i) => (d.value > data[best].value ? i : best), 0);
  const last = data.length - 1;

  return (
    <div ref={setBox} className="relative select-none" onMouseLeave={() => setTip(null)}>
      <div className="relative" style={{ height }}>
        {/* recessive grid: baseline, half, top */}
        {[0, 0.5, 1].map((f) => (
          <div
            key={f}
            className={`absolute left-9 right-0 border-t ${f === 0 ? 'border-slate-300' : 'border-dashed border-slate-100'}`}
            style={{ bottom: f * height }}
          >
            <span className="absolute -left-9 -top-2 w-8 text-right text-[10px] text-slate-400">
              {f === 0 ? '0' : format(max * f)}
            </span>
          </div>
        ))}
        <div className="absolute inset-y-0 left-9 right-0 flex items-end">
          {data.map((d, i) => {
            const h = allZero ? 0 : Math.max((d.value / max) * height, d.value > 0 ? 3 : 0);
            const show = !allZero && d.value > 0 && (i === peak || i === last);
            // Tooltip sits just above the bar (or the label on it), not at the top of the tap area
            const tipAt = (e: React.SyntheticEvent<HTMLElement>) => ({
              x: anchor(e, box).x,
              y: height - h - (show ? 16 : 2),
            });
            return (
              <button
                key={d.key}
                type="button"
                aria-label={tooltip(i).join(', ')}
                className="group relative flex h-full flex-1 items-end justify-center outline-none"
                onMouseEnter={(e) => setTip({ ...tipAt(e), lines: tooltip(i) })}
                onFocus={(e) => setTip({ ...tipAt(e), lines: tooltip(i) })}
                onBlur={() => setTip(null)}
                onClick={(e) => setTip({ ...tipAt(e), lines: tooltip(i) })}
              >
                <span className="absolute inset-x-0.5 inset-y-0 rounded-md group-hover:bg-slate-50 group-focus-visible:ring-2 group-focus-visible:ring-sky-400" />
                {show && (
                  <span
                    className="absolute text-[10px] font-semibold text-slate-700"
                    style={{ bottom: h + 3 }}
                  >
                    {format(d.value)}
                  </span>
                )}
                <span
                  className="relative w-full max-w-6 rounded-t"
                  style={{ height: h, background: SERIES[0] }}
                />
              </button>
            );
          })}
        </div>
        {allZero && (
          <div className="absolute inset-0 left-9 flex items-center justify-center text-xs text-slate-400">
            {emptyText}
          </div>
        )}
      </div>
      <div className="ml-9 mt-1.5 flex">
        {data.map((d) => (
          <span key={d.key} className="flex-1 text-center text-[11px] text-slate-500">
            {d.label}
          </span>
        ))}
      </div>
      <Tooltip tip={tip} />
      <table className="sr-only">
        <tbody>
          {data.map((d, i) => (
            <tr key={d.key}>
              <td>{d.label}</td>
              <td>{tooltip(i).slice(1).join(', ')}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Bar list: categories, one measure, value at the bar tip             */
/* ------------------------------------------------------------------ */
export function BarList({
  data,
  format,
  tooltip,
  emptyText = 'Nothing to show yet',
}: {
  data: { label: string; value: number }[];
  format: (v: number) => string;
  tooltip?: (i: number) => string[];
  emptyText?: string;
}) {
  const [tip, setTip] = useState<Tip>(null);
  const [box, setBox] = useState<HTMLDivElement | null>(null);
  const max = Math.max(...data.map((d) => d.value), 0);
  if (data.length === 0 || max === 0) {
    return <p className="py-4 text-center text-xs text-slate-400">{emptyText}</p>;
  }
  const lines = (i: number) => tooltip?.(i) ?? [data[i].label, format(data[i].value)];

  return (
    <div ref={setBox} className="relative space-y-2.5" onMouseLeave={() => setTip(null)}>
      {data.map((d, i) => (
        <button
          key={d.label}
          type="button"
          aria-label={lines(i).join(', ')}
          className="block w-full rounded-md text-left outline-none hover:bg-slate-50 focus-visible:ring-2 focus-visible:ring-sky-400"
          onMouseEnter={(e) => setTip({ ...anchor(e, box), lines: lines(i) })}
          onFocus={(e) => setTip({ ...anchor(e, box), lines: lines(i) })}
          onBlur={() => setTip(null)}
          onClick={(e) => setTip({ ...anchor(e, box), lines: lines(i) })}
        >
          <div className="truncate text-xs text-slate-600">{d.label}</div>
          <div className="mt-1 flex items-center gap-2">
            <div className="h-3 flex-1">
              <div
                className="h-3 rounded-r"
                style={{ width: `${Math.max((d.value / max) * 100, d.value > 0 ? 2 : 0)}%`, background: SERIES[0] }}
              />
            </div>
            <span className="w-14 shrink-0 text-right text-xs font-semibold tabular-nums text-slate-800">
              {format(d.value)}
            </span>
          </div>
        </button>
      ))}
      <Tooltip tip={tip} />
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Segmented bar: one whole split into parts (stock pipeline)          */
/* ------------------------------------------------------------------ */
export function SegmentedBar({
  parts,
  unit = 'units',
}: {
  parts: { label: string; value: number; color: string; hint?: string }[];
  unit?: string;
}) {
  const [tip, setTip] = useState<Tip>(null);
  const [box, setBox] = useState<HTMLDivElement | null>(null);
  const total = parts.reduce((s, p) => s + p.value, 0);
  const shown = parts.filter((p) => p.value > 0);
  const pct = (v: number) => (total ? Math.round((v / total) * 100) : 0);

  return (
    <div ref={setBox} className="relative" onMouseLeave={() => setTip(null)}>
      {total === 0 ? (
        <div className="h-3 rounded bg-slate-100" />
      ) : (
        <div className="flex h-3 gap-0.5" role="img" aria-label={parts.map((p) => `${p.label} ${p.value}`).join(', ')}>
          {shown.map((p, i) => (
            <button
              key={p.label}
              type="button"
              aria-label={`${p.label}: ${p.value} ${unit}, ${pct(p.value)}%`}
              className={`h-3 outline-none focus-visible:ring-2 focus-visible:ring-sky-400 ${
                i === 0 ? 'rounded-l' : ''
              } ${i === shown.length - 1 ? 'rounded-r' : ''}`}
              style={{ flexGrow: p.value, flexBasis: 0, background: p.color, minWidth: 4 }}
              onMouseEnter={(e) =>
                setTip({ ...anchor(e, box), lines: [p.label, `${p.value} ${unit} · ${pct(p.value)}%`] })
              }
              onFocus={(e) =>
                setTip({ ...anchor(e, box), lines: [p.label, `${p.value} ${unit} · ${pct(p.value)}%`] })
              }
              onBlur={() => setTip(null)}
            />
          ))}
        </div>
      )}
      {/* Legend in block order; the number lives here, not on the bar */}
      <div className="mt-3 grid grid-cols-3 gap-2">
        {parts.map((p) => (
          <div key={p.label} className="min-w-0">
            <div className="flex items-center gap-1.5 text-[11px] text-slate-500">
              <span className="h-2.5 w-2.5 shrink-0 rounded-sm" style={{ background: p.color }} />
              <span className="truncate">{p.label}</span>
            </div>
            <div className="mt-0.5 text-lg font-bold tabular-nums text-slate-900">{p.value}</div>
            {p.hint && <div className="truncate text-[11px] text-slate-500">{p.hint}</div>}
          </div>
        ))}
      </div>
      <Tooltip tip={tip} />
    </div>
  );
}
