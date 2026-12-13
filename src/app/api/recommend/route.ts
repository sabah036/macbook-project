import { NextResponse } from 'next/server';
import { z } from 'zod';
import { USE_CASES, WEIGHTS, criteriaFor, recommendForBuyer, type UseCase } from '@/lib/recommend/buyer';
import { loadSellableStock } from '@/lib/recommend/load-stock';
import { buildListingTitle } from '@/lib/listings/template-builder';
import { getSupabaseServerClient } from '@/lib/supabase/server';

const Body = z.object({
  useCase: z.enum(Object.keys(USE_CASES) as [UseCase, ...UseCase[]]),
  budget: z.number().positive().nullish(),
  family: z.enum(['MacBook Air', 'MacBook Pro']).nullish(),
  minRam: z.number().positive().nullish(),
  minStorage: z.number().positive().nullish(),
  includeFaulty: z.boolean().optional(),
  condition: z.enum(['any', 'new', 'used']).optional(),
  limit: z.number().int().min(1).max(50).optional(),
});

export async function POST(req: Request) {
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: 'Invalid request' }, { status: 400 });
  const { limit = 10, ...request } = parsed.data;

  const supabase = getSupabaseServerClient();
  await supabase.rpc('release_expired_reservations');
  const { units, error } = await loadSellableStock(supabase);
  if (error) return NextResponse.json({ error }, { status: 500 });

  const result = recommendForBuyer(units, request);
  return NextResponse.json({
    useCase: request.useCase,
    criteria: criteriaFor(request.useCase),
    weights: WEIGHTS[request.useCase],
    considered: result.considered,
    excluded: result.excluded,
    results: group(result.ranked).slice(0, limit).map(({ r, ids }, i) => ({
      rank: i + 1,
      count: ids.length,
      unitIds: ids,
      score: Number(r.score.toFixed(4)),
      distanceToIdeal: Number(r.distanceToIdeal.toFixed(4)),
      distanceToWorst: Number(r.distanceToWorst.toFixed(4)),
      strengths: r.strengths,
      weaknesses: r.weaknesses,
      details: r.details,
      unit: { ...r.unit, title: buildListingTitle(r.unit) },
    })),
  });
}

/**
 * Identical machines (same title, price and condition, e.g. several sealed units
 * of one configuration) get the same score; show them once with a count.
 */
function group<T extends { id: string; score: number; unit: Parameters<typeof buildListingTitle>[0] & { discount_price: number | null; selling_price: number | null; condition_grade: string | null } }>(ranked: T[]) {
  const out: { r: T; ids: string[] }[] = [];
  const seen = new Map<string, { r: T; ids: string[] }>();
  for (const r of ranked) {
    const key = [buildListingTitle(r.unit), r.unit.discount_price ?? r.unit.selling_price, r.unit.condition_grade, r.score.toFixed(6)].join('|');
    const g = seen.get(key);
    if (g) g.ids.push(r.id);
    else {
      const ng = { r, ids: [r.id] };
      seen.set(key, ng);
      out.push(ng);
    }
  }
  return out;
}
