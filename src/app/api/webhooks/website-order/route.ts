import { NextResponse } from 'next/server';
import { getSupabaseServerClient } from '@/lib/supabase/server';

/**
 * Signed webhook endpoint for future website order sync (FR-14).
 */
export async function POST(req: Request) {
  const secret = process.env.WEBSITE_WEBHOOK_SECRET;
  const headerSecret = req.headers.get('x-webhook-secret');

  if (!secret || headerSecret !== secret) {
    return NextResponse.json({ error: 'Unauthorized webhook' }, { status: 401 });
  }

  const body = await req.json();
  const { serial_number, unit_id, sold_price, customer_name, customer_phone, payment_method } =
    body;

  if (!unit_id && !serial_number) {
    return NextResponse.json(
      { error: 'unit_id or serial_number is required' },
      { status: 400 },
    );
  }

  const supabase = getSupabaseServerClient();
  const lookup = unit_id
    ? supabase.from('units').select('id, status, selling_price').eq('id', unit_id).maybeSingle()
    : supabase
        .from('units')
        .select('id, status, selling_price')
        .eq('serial_number', String(serial_number).toUpperCase())
        .maybeSingle();

  const { data: unit, error } = await lookup;
  if (error || !unit) {
    return NextResponse.json({ error: 'Unit not found' }, { status: 404 });
  }

  if (unit.status === 'sold') {
    return NextResponse.json({ ok: true, alreadySold: true });
  }

  await supabase
    .from('units')
    .update({ status: 'sold', reserved_until: null, pre_reserve_status: null })
    .eq('id', unit.id);

  await supabase.from('sales').insert({
    unit_id: unit.id,
    sold_price: Number(sold_price || unit.selling_price || 0),
    channel: 'website',
    payment_method: payment_method || 'Online',
    customer_name: customer_name || null,
    customer_phone: customer_phone || null,
    sold_by: 'website-webhook',
  });

  await supabase.from('audit_log').insert({
    unit_id: unit.id,
    actor_name: 'website-webhook',
    source: 'webhook',
    field: 'status',
    old_value: unit.status,
    new_value: 'sold',
    reason: 'Order received via website webhook',
  });

  return NextResponse.json({ ok: true, unitId: unit.id });
}
