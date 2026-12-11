import { toAppStorageUrl } from '@/lib/media/storage-url';
import { NextResponse } from 'next/server';
import {
  buildConfigKey,
  buildListingDescription,
  buildListingTitle,
} from '@/lib/listings/template-builder';
import { getSupabaseServerClient } from '@/lib/supabase/server';

export async function GET(
  _req: Request,
  context: { params: Promise<{ unitId: string }> },
) {
  const { unitId } = await context.params;
  const supabase = getSupabaseServerClient();

  const [unitRes, finRes, checksRes, photosRes, runsRes, priceRes, auditRes] =
    await Promise.all([
      supabase
        .from('units')
        .select('*, supplier:suppliers(id, name), listing:listings(*)')
        .eq('id', unitId)
        .single(),
      supabase.from('unit_financials').select('cost_price').eq('unit_id', unitId).maybeSingle(),
      supabase.from('unit_checks').select('*').eq('unit_id', unitId).maybeSingle(),
      supabase.from('unit_photos').select('*').eq('unit_id', unitId).order('sort_order'),
      supabase
        .from('extraction_runs')
        .select('*')
        .eq('unit_id', unitId)
        .order('created_at', { ascending: false })
        .limit(5),
      supabase
        .from('price_history')
        .select('*')
        .eq('unit_id', unitId)
        .order('changed_at', { ascending: false }),
      supabase
        .from('audit_log')
        .select('*')
        .eq('unit_id', unitId)
        .order('at', { ascending: false })
        .limit(50),
    ]);

  if (unitRes.error || !unitRes.data) {
    return NextResponse.json(
      { error: unitRes.error?.message || 'Unit not found' },
      { status: 404 },
    );
  }

  // Generate signed URLs for private spec-originals so the reviewer can inspect them
  const photos = await Promise.all(
    (photosRes.data ?? []).map(async (p) => {
      if (p.kind === 'about_screen' || p.kind === 'power_screen') {
        const { data } = await supabase.storage
          .from('spec-originals')
          .createSignedUrl(p.original_path, 3600);
        return {
          ...p,
          display_path: toAppStorageUrl(p.display_path),
          signed_url: toAppStorageUrl(data?.signedUrl),
        };
      }
      return { ...p, display_path: toAppStorageUrl(p.display_path) };
    }),
  );

  return NextResponse.json({
    unit: {
      ...unitRes.data,
      cost_price: finRes.data?.cost_price ?? 0,
      unit_checks: checksRes.data ?? null,
      unit_photos: photos,
    },
    extractionRuns: runsRes.data ?? [],
    priceHistory: priceRes.data ?? [],
    auditLog: auditRes.data ?? [],
  });
}

export async function PATCH(
  req: Request,
  context: { params: Promise<{ unitId: string }> },
) {
  const { unitId } = await context.params;
  const body = await req.json();
  const supabase = getSupabaseServerClient();

  const { data: current, error: curErr } = await supabase
    .from('units')
    .select('*')
    .eq('id', unitId)
    .single();

  if (curErr || !current) {
    return NextResponse.json({ error: 'Unit not found' }, { status: 404 });
  }

  const {
    cost_price,
    unit_checks,
    edited_fields,
    reserve_days,
    ...unitPatch
  } = body;

  // Duplicate serial check (FR-4)
  if (unitPatch.serial_number && unitPatch.serial_number !== current.serial_number) {
    const cleanSerial = String(unitPatch.serial_number).trim().toUpperCase();
    unitPatch.serial_number = cleanSerial;

    const { data: dup } = await supabase
      .from('units')
      .select('id, internal_code, status')
      .eq('serial_number', cleanSerial)
      .neq('id', unitId)
      .maybeSingle();

    if (dup) {
      return NextResponse.json(
        {
          error: `Duplicate serial ${cleanSerial} already exists (${dup.internal_code}, ${dup.status}). Use Returns flow if this unit came back.`,
        },
        { status: 409 },
      );
    }
  }

  // Handle Reservation hold window (FR-13, default 2 days / 48h)
  if (unitPatch.status === 'reserved' && current.status !== 'reserved') {
    const days = Number(reserve_days || 2);
    unitPatch.pre_reserve_status = current.status;
    unitPatch.reserved_until = new Date(
      Date.now() + days * 24 * 60 * 60 * 1000,
    ).toISOString();
  } else if (unitPatch.status && unitPatch.status !== 'reserved') {
    unitPatch.reserved_until = null;
    unitPatch.pre_reserve_status = null;
  }

  // Track manually edited fields (FR-11)
  if (Array.isArray(edited_fields) && edited_fields.length > 0) {
    const merged = Array.from(
      new Set([...(current.manually_edited_fields ?? []), ...edited_fields]),
    );
    unitPatch.manually_edited_fields = merged;
  }

  // Update checklists first so DB lock trigger sees latest values
  if (unit_checks) {
    const { error: chkErr } = await supabase.from('unit_checks').upsert(
      {
        unit_id: unitId,
        activation_lock_off: Boolean(unit_checks.activation_lock_off),
        mdm_free: Boolean(unit_checks.mdm_free),
        firmware_password_off: Boolean(unit_checks.firmware_password_off),
        functional_results: unit_checks.functional_results ?? [],
        checked_at: new Date().toISOString(),
      },
      { onConflict: 'unit_id' },
    );
    if (chkErr) {
      return NextResponse.json({ error: chkErr.message }, { status: 400 });
    }
  }

  if (cost_price !== undefined) {
    await supabase.from('unit_financials').upsert(
      {
        unit_id: unitId,
        cost_price: Number(cost_price || 0),
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'unit_id' },
    );
  }

  // Group under listings when specs are populated
  const mergedUnit = { ...current, ...unitPatch, unit_checks };
  if (mergedUnit.model_family && mergedUnit.chip && mergedUnit.ram_gb && mergedUnit.storage_gb) {
    const configKey = buildConfigKey(mergedUnit);
    const title = buildListingTitle(mergedUnit);
    const description = buildListingDescription(mergedUnit);

    const { data: listingRow } = await supabase
      .from('listings')
      .upsert(
        {
          config_key: configKey,
          slug: configKey,
          title,
          description,
        },
        { onConflict: 'config_key' },
      )
      .select('id')
      .single();

    if (listingRow) {
      unitPatch.listing_id = listingRow.id;
    }
  }

  if (Object.keys(unitPatch).length > 0) {
    const { error: updErr } = await supabase
      .from('units')
      .update(unitPatch)
      .eq('id', unitId);

    if (updErr) {
      return NextResponse.json({ error: updErr.message }, { status: 400 });
    }

    // Write audit log entries for changed fields (FR-24)
    const auditRows = Object.keys(unitPatch)
      .filter((k) => current[k] !== unitPatch[k] && k !== 'manually_edited_fields')
      .map((field) => ({
        unit_id: unitId,
        actor_name: 'dev-owner',
        source: 'app',
        field,
        old_value: current[field] ?? null,
        new_value: unitPatch[field] ?? null,
      }));

    if (auditRows.length > 0) {
      await supabase.from('audit_log').insert(auditRows);
    }
  }

  return NextResponse.json({ ok: true });
}
