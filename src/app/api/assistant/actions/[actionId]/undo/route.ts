import { NextResponse } from 'next/server';
import { getSupabaseServerClient } from '@/lib/supabase/server';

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
    return NextResponse.json({ error: 'Action not found' }, { status: 404 });
  }

  if (action.status !== 'confirmed') {
    return NextResponse.json(
      { error: `Cannot undo action in status "${action.status}"` },
      { status: 409 },
    );
  }

  const unitId = action.target_unit_ids[0];
  const before = action.before_snapshot as Record<string, unknown>;
  const payload = action.payload as Record<string, unknown>;

  if (action.tool_name === 'add_sealed_macbook') {
    // Remove the listed units only if none has been sold or put on hold since
    const ids: string[] = action.target_unit_ids ?? [];
    const { data: still } = await supabase.from('units').select('id').in('id', ids).eq('status', 'published');
    if ((still ?? []).length !== ids.length) {
      return NextResponse.json(
        { error: 'One of these MacBooks has been sold or put on hold, so this can no longer be undone here.' },
        { status: 409 },
      );
    }
    const { data: photos } = await supabase.from('unit_photos').select('original_path').in('unit_id', ids);
    if (photos?.length) await supabase.storage.from('product-photos').remove(photos.map((p) => p.original_path));
    const { error: delErr } = await supabase.from('units').delete().in('id', ids);
    if (delErr) return NextResponse.json({ error: delErr.message }, { status: 409 });
    await supabase
      .from('pending_assistant_actions')
      .update({ status: 'undone', undone_at: new Date().toISOString() })
      .eq('id', actionId);
    return NextResponse.json({ ok: true });
  }

  if (action.tool_name === 'add_macbook') {
    // Only remove it if nothing has happened to it since (still a draft)
    const { data: removed, error: delErr } = await supabase
      .from('units')
      .delete()
      .eq('id', unitId)
      .eq('status', 'draft')
      .select('id')
      .maybeSingle();
    if (delErr || !removed) {
      return NextResponse.json(
        { error: delErr?.message || 'This MacBook has moved on from intake, so it can no longer be undone here.' },
        { status: 409 },
      );
    }
    await supabase
      .from('pending_assistant_actions')
      .update({ status: 'undone', undone_at: new Date().toISOString() })
      .eq('id', actionId);
    return NextResponse.json({ ok: true });
  }

  if (action.tool_name === 'mark_sold' && payload.created_sale_id) {
    await supabase.from('sales').delete().eq('id', payload.created_sale_id);
  }

  const { error: restoreErr } = await supabase
    .from('units')
    .update(before)
    .eq('id', unitId);

  if (restoreErr) {
    return NextResponse.json({ error: restoreErr.message }, { status: 500 });
  }

  await supabase
    .from('pending_assistant_actions')
    .update({ status: 'undone', undone_at: new Date().toISOString() })
    .eq('id', actionId);

  await supabase.from('audit_log').insert({
    unit_id: unitId,
    actor_name: 'dev-owner',
    source: 'assistant',
    field: 'undo',
    old_value: payload,
    new_value: before,
    reason: `Undid assistant ${action.tool_name}`,
  });

  return NextResponse.json({ ok: true, restored: before });
}
