import { NextResponse } from 'next/server';
import { getSupabaseServerClient } from '@/lib/supabase/server';

export async function GET() {
  const supabase = getSupabaseServerClient();
  const [{ data: batches, error: bErr }, { data: suppliers, error: sErr }] =
    await Promise.all([
      supabase
        .from('intake_batches')
        .select('*, supplier:suppliers(id, name)')
        .order('received_at', { ascending: false })
        .limit(30),
      supabase.from('suppliers').select('id, name, contact').order('name'),
    ]);

  if (bErr || sErr) {
    return NextResponse.json(
      { error: bErr?.message || sErr?.message },
      { status: 500 },
    );
  }

  return NextResponse.json({ batches: batches ?? [], suppliers: suppliers ?? [] });
}

export async function POST(req: Request) {
  const body = await req.json();
  const supabase = getSupabaseServerClient();

  const now = new Date();
  const yymm = `${String(now.getFullYear()).slice(-2)}${String(now.getMonth() + 1).padStart(2, '0')}`;
  const suffix = String(Math.floor(100 + Math.random() * 900));
  const batchCode = `BATCH-${yymm}-${suffix}`;

  const { data, error } = await supabase
    .from('intake_batches')
    .insert({
      batch_code: batchCode,
      supplier_id: body.supplier_id || null,
      notes: body.notes || null,
    })
    .select('*, supplier:suppliers(id, name)')
    .single();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  return NextResponse.json({ batch: data }, { status: 201 });
}
