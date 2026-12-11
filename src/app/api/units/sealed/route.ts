import { NextResponse } from 'next/server';
import { getSupabaseServerClient } from '@/lib/supabase/server';
import { createSealedUnits } from '@/lib/units/create-sealed';

/** List brand-new sealed MacBooks straight to "For sale" (no photos/inspection). */
export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  if (!body) return NextResponse.json({ error: 'Invalid request' }, { status: 400 });

  const result = await createSealedUnits(getSupabaseServerClient(), {
    productId: String(body.productId ?? ''),
    variantId: String(body.variantId ?? ''),
    ram_gb: Number(body.ram_gb),
    storage_gb: Number(body.storage_gb),
    colour: String(body.colour ?? ''),
    selling_price: Number(body.selling_price),
    market_price: body.market_price ? Number(body.market_price) : null,
    cost_price: body.cost_price == null || body.cost_price === '' ? null : Number(body.cost_price),
    serials: Array.isArray(body.serials) ? body.serials : [null],
    supplier_id: body.supplier_id || null,
    notes: body.notes ?? null,
  });

  if ('error' in result && result.error) {
    return NextResponse.json({ error: result.error, created: result.created ?? [] }, { status: 400 });
  }
  return NextResponse.json({ created: result.created }, { status: 201 });
}
