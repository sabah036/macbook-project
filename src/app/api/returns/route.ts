import { NextResponse } from 'next/server';
import { getSupabaseServerClient } from '@/lib/supabase/server';

export async function POST(req: Request) {
  const body = await req.json();
  const { unit_id, sale_id, reason, outcome } = body as {
    unit_id: string;
    sale_id?: string | null;
    reason: string;
    outcome: 'restock' | 'faulty';
  };

  if (!unit_id || !reason || !outcome) {
    return NextResponse.json(
      { error: 'unit_id, reason, and outcome (restock | faulty) are required' },
      { status: 400 },
    );
  }

  const supabase = getSupabaseServerClient();

  const { data: retRow, error: retErr } = await supabase
    .from('returns')
    .insert({
      unit_id,
      sale_id: sale_id || null,
      reason,
      outcome,
    })
    .select('*')
    .single();

  if (retErr) {
    return NextResponse.json({ error: retErr.message }, { status: 500 });
  }

  // Reopen the same unit preserving its full history (FR-19)
  const nextStatus = outcome === 'restock' ? 'returned' : 'archived';
  const { error: updErr } = await supabase
    .from('units')
    .update({ status: nextStatus })
    .eq('id', unit_id);

  if (updErr) {
    return NextResponse.json({ error: updErr.message }, { status: 500 });
  }

  await supabase.from('audit_log').insert({
    unit_id,
    actor_name: 'dev-owner',
    source: 'app',
    field: 'status',
    old_value: 'sold',
    new_value: nextStatus,
    reason: `Return (${outcome}): ${reason}`,
  });

  return NextResponse.json({ returnRecord: retRow, nextStatus }, { status: 201 });
}
