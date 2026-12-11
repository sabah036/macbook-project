import { NextResponse } from 'next/server';
import { createDraftUnit } from '@/lib/units/create-unit';
import { getSupabaseServerClient } from '@/lib/supabase/server';

export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  const supabase = getSupabaseServerClient();

  const { unit, error } = await createDraftUnit(supabase, {
    batch_id: body.batch_id || null,
    supplier_id: body.supplier_id || null,
  });
  if (error || !unit) {
    return NextResponse.json({ error: error || 'Failed to create draft unit' }, { status: 500 });
  }

  return NextResponse.json({ unit }, { status: 201 });
}
