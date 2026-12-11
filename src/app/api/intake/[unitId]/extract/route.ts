import { after, NextResponse } from 'next/server';
import { extractSpecsFromPhotos } from '@/lib/ai/extract-specs';
import { checkMonthlySpendCap, getVisionModel } from '@/lib/ai/provider';
import { getSupabaseServerClient } from '@/lib/supabase/server';

const EXTRACTABLE_FIELDS = [
  'model_id',
  'model_family',
  'display_in',
  'release_label',
  'chip',
  'ram_gb',
  'storage_gb',
  'serial_number',
  'macos_version',
  'warranty_status',
  'cycle_count',
  'battery_condition',
  'max_capacity_pct',
  'charger_w',
] as const;

export async function POST(
  _req: Request,
  context: { params: Promise<{ unitId: string }> },
) {
  const { unitId } = await context.params;
  const supabase = getSupabaseServerClient();

  const spend = await checkMonthlySpendCap();
  if (!spend.allowed) {
    return NextResponse.json(
      {
        error: `Monthly AI spend cap reached ($${spend.spentUsd} / $${spend.capUsd}). Use manual dropdowns.`,
      },
      { status: 429 },
    );
  }

  const { data: photos, error: photosErr } = await supabase
    .from('unit_photos')
    .select('id, kind, original_path')
    .eq('unit_id', unitId)
    .in('kind', ['about_screen', 'power_screen'])
    // Newest first so a retake replaces the earlier shot
    .order('taken_at', { ascending: false });

  if (photosErr) {
    return NextResponse.json({ error: photosErr.message }, { status: 500 });
  }

  const aboutPhoto = photos?.find((p) => p.kind === 'about_screen');
  const powerPhoto = photos?.find((p) => p.kind === 'power_screen');

  if (!aboutPhoto || !powerPhoto) {
    return NextResponse.json(
      { error: 'Both About and Power spec photos are required before extraction' },
      { status: 400 },
    );
  }

  const { modelName } = getVisionModel();
  const { data: runRow, error: runErr } = await supabase
    .from('extraction_runs')
    .insert({
      unit_id: unitId,
      model_used: modelName,
      status: 'queued',
      about_photo_id: aboutPhoto.id,
      power_photo_id: powerPhoto.id,
    })
    .select('id')
    .single();

  if (runErr || !runRow) {
    return NextResponse.json(
      { error: runErr?.message || 'Failed to queue extraction run' },
      { status: 500 },
    );
  }

  after(async () => {
    const bgSupabase = getSupabaseServerClient();
    await bgSupabase
      .from('extraction_runs')
      .update({ status: 'processing' })
      .eq('id', runRow.id);

    try {
      const [aboutRes, powerRes] = await Promise.all([
        bgSupabase.storage.from('spec-originals').download(aboutPhoto.original_path),
        bgSupabase.storage.from('spec-originals').download(powerPhoto.original_path),
      ]);

      if (aboutRes.error || !aboutRes.data || powerRes.error || !powerRes.data) {
        throw new Error('Could not download original spec photos from storage');
      }

      const aboutBuf = Buffer.from(await aboutRes.data.arrayBuffer());
      const powerBuf = Buffer.from(await powerRes.data.arrayBuffer());

      const result = await extractSpecsFromPhotos(
        aboutBuf,
        aboutRes.data.type || 'image/jpeg',
        powerBuf,
        powerRes.data.type || 'image/jpeg',
      );

      // Preserve any fields the user manually edited (FR-11)
      const { data: unitRow } = await bgSupabase
        .from('units')
        .select('manually_edited_fields, serial_number')
        .eq('id', unitId)
        .single();

      const editedSet = new Set<string>(unitRow?.manually_edited_fields ?? []);
      const patch: Record<string, unknown> = {};

      for (const field of EXTRACTABLE_FIELDS) {
        if (editedSet.has(field)) continue;
        const val = result.validated[field];
        if (val !== undefined) {
          patch[field] = val;
        }
      }

      // Check duplicate serial before applying (FR-4)
      const flagged = new Set(result.validated.flagged_fields);
      if (patch.serial_number && typeof patch.serial_number === 'string') {
        const { data: existing } = await bgSupabase
          .from('units')
          .select('id, status, internal_code')
          .eq('serial_number', patch.serial_number)
          .neq('id', unitId)
          .maybeSingle();

        if (existing) {
          flagged.add('serial_number');
          patch.serial_number = null;
          result.validated.warnings.push(
            `Duplicate serial detected (matches ${existing.internal_code}, status: ${existing.status})`,
          );
        }
      }

      if (Object.keys(patch).length > 0) {
        await bgSupabase.from('units').update(patch).eq('id', unitId);
      }

      await bgSupabase
        .from('extraction_runs')
        .update({
          status: 'completed',
          model_used: result.modelUsed,
          raw_json: result.raw,
          validated_json: result.validated,
          field_confidence: result.raw.confidence ?? {},
          flagged_fields: Array.from(flagged),
          estimated_cost_usd: result.estimatedCostUsd,
          completed_at: new Date().toISOString(),
        })
        .eq('id', runRow.id);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Extraction failed';
      await bgSupabase
        .from('extraction_runs')
        .update({
          status: 'failed',
          error_message: message,
          completed_at: new Date().toISOString(),
        })
        .eq('id', runRow.id);
    }
  });

  return NextResponse.json({ runId: runRow.id, status: 'queued' }, { status: 202 });
}
