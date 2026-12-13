import { conditionLabel } from '@/lib/units/condition';

/** "New" (green) for sealed units, "Pre-owned · Grade B" (grey) for used ones. */
export function ConditionBadge({
  grade,
  showGrade = true,
  className = '',
}: {
  grade: string | null | undefined;
  showGrade?: boolean;
  className?: string;
}) {
  const c = conditionLabel(grade);
  return (
    <span
      className={`inline-flex shrink-0 items-center rounded-full px-2 py-0.5 text-[11px] font-semibold ${
        c.kind === 'new' ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-100 text-slate-700'
      } ${className}`}
    >
      {c.label}
      {showGrade && c.grade ? <span className="font-medium text-slate-500">&nbsp;· {c.grade}</span> : null}
    </span>
  );
}
