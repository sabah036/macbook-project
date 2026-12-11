import { NextResponse } from 'next/server';
import { getSupabaseServerClient } from '@/lib/supabase/server';

export async function GET() {
  const supabase = getSupabaseServerClient();
  const { data, error } = await supabase
    .from('sales')
    .select(
      '*, unit:units(id, internal_code, serial_number, model_family, display_in, chip, ram_gb, storage_gb, status, unit_financials(cost_price))',
    )
    .order('sold_at', { ascending: false })
    .limit(100);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ sales: data ?? [] });
}

export async function POST(req: Request) {
  const body = await req.json();
  const { unit_id, sold_price, sold_at, channel, payment_method, customer_name, customer_phone } =
    body;

  if (!unit_id || !sold_price || Number(sold_price) <= 0) {
    return NextResponse.json(
      { error: 'unit_id and positive sold_price are required' },
      { status: 400 },
    );
  }

  const supabase = getSupabaseServerClient();

  const { data: unitRow, error: updErr } = await supabase
    .from('units')
    .update({ status: 'sold', reserved_until: null, pre_reserve_status: null })
    .eq('id', unit_id)
    .neq('status', 'sold')
    .select('id, status')
    .maybeSingle();

  if (updErr || !unitRow) {
    return NextResponse.json(
      { error: updErr?.message || 'Unit is already sold or not found' },
      { status: 409 },
    );
  }

  const { data: sale, error: saleErr } = await supabase
    .from('sales')
    .insert({
      unit_id,
      sold_price: Number(sold_price),
      sold_at: sold_at || new Date().toISOString(),
      channel: channel || 'walk_in',
      payment_method: payment_method || 'Cash',
      customer_name: customer_name || null,
      customer_phone: customer_phone || null,
    })
    .select('*')
    .single();

  if (saleErr) {
    return NextResponse.json({ error: saleErr.message }, { status: 500 });
  }

  await supabase.from('audit_log').insert({
    unit_id,
    actor_name: 'dev-owner',
    source: 'app',
    field: 'status',
    new_value: 'sold',
    reason: `Sold via ${channel || 'walk_in'} for ${sold_price}`,
  });

  return NextResponse.json({ sale }, { status: 201 });
}
