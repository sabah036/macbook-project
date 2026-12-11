import { createSealedUnits, type SealedInput } from '@/lib/units/create-sealed';
import { NextResponse } from 'next/server';
import { getSupabaseServerClient } from '@/lib/supabase/server';
import { createDraftUnit, type NewUnitSpecs } from '@/lib/units/create-unit';

export async function POST(
  _req: Request,
  context: { params: Promise<{ actionId: string }> },
) {
  const { actionId } = await context.params;
  const supabase = getSupabaseServerClient();

  const { data: action, error: fetchErr } = await supabase
    .from('pending_assistant_actions')
    .select('*')
    .eq('id', actionId)
    .single();

  if (fetchErr || !action) {
    return NextResponse.json({ error: 'Pending action not found' }, { status: 404 });
  }

  if (action.status !== 'pending') {
    return NextResponse.json(
      { error: `Action already ${action.status}` },
      { status: 409 },
    );
  }

  if (new Date(action.expires_at).getTime() < Date.now()) {
    await supabase
      .from('pending_assistant_actions')
      .update({ status: 'expired' })
      .eq('id', actionId);
    return NextResponse.json({ error: 'Confirmation expired' }, { status: 410 });
  }

  const unitId = action.target_unit_ids[0];
  const payload = action.payload as Record<string, unknown>;

  if (action.tool_name === 'add_sealed_macbook') {
    const result = await createSealedUnits(supabase, payload as unknown as SealedInput);
    const ids = (result.created ?? []).map((c) => c.id);
    if ('error' in result && result.error && !ids.length) {
      return NextResponse.json({ error: result.error }, { status: 409 });
    }
    await supabase
      .from('pending_assistant_actions')
      .update({ status: 'confirmed', confirmed_at: new Date().toISOString(), target_unit_ids: ids })
      .eq('id', actionId);
    const codes = (result.created ?? []).map((c) => c.internal_code);
    return NextResponse.json({
      ok: true,
      actionId,
      undoAvailable: true,
      unitId: ids.length === 1 ? ids[0] : undefined,
      internalCode: codes.join(', '),
      ...('error' in result && result.error ? { warning: result.error } : {}),
    });
  }

  if (action.tool_name === 'add_macbook') {
    const { unit, error } = await createDraftUnit(supabase, {
      specs: payload.specs as NewUnitSpecs,
      cost_price: (payload.cost_price as number | null) ?? 0,
      source: 'assistant',
    });
    if (error || !unit) {
      return NextResponse.json({ error: error || 'Could not add the MacBook' }, { status: 409 });
    }
    await supabase
      .from('pending_assistant_actions')
      .update({
        status: 'confirmed',
        confirmed_at: new Date().toISOString(),
        target_unit_ids: [unit.id],
      })
      .eq('id', actionId);
    return NextResponse.json({
      ok: true,
      actionId,
      undoAvailable: true,
      unitId: unit.id,
      internalCode: unit.internal_code,
    });
  }

  if (action.tool_name === 'mark_sold') {
    const { data: updated, error: updErr } = await supabase
      .from('units')
      .update({ status: 'sold', reserved_until: null, pre_reserve_status: null })
      .eq('id', unitId)
      .neq('status', 'sold')
      .select('id')
      .maybeSingle();

    if (updErr || !updated) {
      return NextResponse.json(
        { error: updErr?.message || 'Unit is already sold or unavailable' },
        { status: 409 },
      );
    }

    const { data: saleRow, error: saleErr } = await supabase
      .from('sales')
      .insert({
        unit_id: unitId,
        sold_price: Number(payload.sold_price),
        channel: payload.channel || 'walk_in',
        payment_method: String(payload.payment_method || 'Cash'),
        customer_name: payload.customer_name || null,
        customer_phone: payload.customer_phone || null,
      })
      .select('id')
      .single();

    if (saleErr) {
      return NextResponse.json({ error: saleErr.message }, { status: 500 });
    }

    await supabase
      .from('pending_assistant_actions')
      .update({
        status: 'confirmed',
        confirmed_at: new Date().toISOString(),
        payload: { ...payload, created_sale_id: saleRow.id },
      })
      .eq('id', actionId);

    await supabase.from('audit_log').insert({
      unit_id: unitId,
      actor_name: 'dev-owner',
      source: 'assistant',
      field: 'status',
      old_value: action.before_snapshot.status,
      new_value: 'sold',
      reason: `Sold via AI assistant for ${payload.sold_price}`,
    });

    return NextResponse.json({ ok: true, actionId, undoAvailable: true, unitId });
  }

  if (action.tool_name === 'update_unit') {
    const { error: updErr } = await supabase
      .from('units')
      .update(payload)
      .eq('id', unitId);

    if (updErr) {
      return NextResponse.json({ error: updErr.message }, { status: 400 });
    }

    await supabase
      .from('pending_assistant_actions')
      .update({ status: 'confirmed', confirmed_at: new Date().toISOString() })
      .eq('id', actionId);

    await supabase.from('audit_log').insert({
      unit_id: unitId,
      actor_name: 'dev-owner',
      source: 'assistant',
      field: 'unit_update',
      old_value: action.before_snapshot,
      new_value: payload,
      reason: 'Updated via AI assistant',
    });

    return NextResponse.json({ ok: true, actionId, undoAvailable: true });
  }

  if (action.tool_name === 'archive_unit') {
    const { error: updErr } = await supabase
      .from('units')
      .update({ status: 'archived' })
      .eq('id', unitId);

    if (updErr) {
      return NextResponse.json({ error: updErr.message }, { status: 400 });
    }

    await supabase
      .from('pending_assistant_actions')
      .update({ status: 'confirmed', confirmed_at: new Date().toISOString() })
      .eq('id', actionId);

    await supabase.from('audit_log').insert({
      unit_id: unitId,
      actor_name: 'dev-owner',
      source: 'assistant',
      field: 'status',
      old_value: action.before_snapshot.status,
      new_value: 'archived',
      reason: String(payload.reason || 'Archived via assistant'),
    });

    return NextResponse.json({ ok: true, actionId, undoAvailable: true });
  }

  return NextResponse.json({ error: 'Unsupported tool action' }, { status: 400 });
}
