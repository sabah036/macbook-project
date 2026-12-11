import type { SupabaseClient } from '@supabase/supabase-js';
import { defaultFunctionalResults } from '@/lib/catalogue/mac-models';

export interface NewUnitSpecs {
  model_id?: string | null;
  model_family?: string | null;
  display_in?: number | null;
  release_label?: string | null;
  chip?: string | null;
  cpu_cores?: number | null;
  gpu_cores?: number | null;
  ram_gb?: number | null;
  storage_gb?: number | null;
  serial_number?: string | null;
  colour?: string | null;
  condition_grade?: 'sealed' | 'mint' | 'grade_a' | 'grade_b' | 'grade_c' | null;
  charger_w?: number | null;
  accessories?: string[];
  cycle_count?: number | null;
  selling_price?: number | null;
  market_price?: number | null;
  notes?: string | null;
}

/**
 * Creates a draft unit with its code, checklist and financials rows.
 * Used by Intake ("Add a MacBook") and the AI assistant (add_macbook).
 */
export async function createDraftUnit(
  supabase: SupabaseClient,
  opts: {
    batch_id?: string | null;
    supplier_id?: string | null;
    specs?: NewUnitSpecs;
    cost_price?: number | null;
    source?: 'app' | 'assistant';
  } = {},
): Promise<{ unit?: Record<string, unknown> & { id: string; internal_code: string }; error?: string }> {
  const { data: codeData, error: codeErr } = await supabase.rpc('next_internal_code');
  if (codeErr || !codeData) return { error: codeErr?.message || 'Failed to generate unit code' };

  let supplierId = opts.supplier_id || null;
  if (opts.batch_id && !supplierId) {
    const { data: batch } = await supabase
      .from('intake_batches')
      .select('supplier_id, unit_count')
      .eq('id', opts.batch_id)
      .maybeSingle();
    if (batch) {
      supplierId = batch.supplier_id;
      await supabase
        .from('intake_batches')
        .update({ unit_count: (batch.unit_count ?? 0) + 1 })
        .eq('id', opts.batch_id);
    }
  }

  const { data: unit, error: unitErr } = await supabase
    .from('units')
    .insert({
      ...(opts.specs ?? {}),
      internal_code: String(codeData),
      batch_id: opts.batch_id || null,
      supplier_id: supplierId,
      status: 'draft',
    })
    .select('*')
    .single();

  if (unitErr || !unit) {
    const dup = unitErr?.code === '23505' && /serial/i.test(unitErr.message);
    return {
      error: dup
        ? `Serial ${opts.specs?.serial_number} is already in the system`
        : unitErr?.message || 'Failed to create draft unit',
    };
  }

  const source = opts.source ?? 'app';
  await Promise.all([
    supabase.from('unit_checks').insert({
      unit_id: unit.id,
      activation_lock_off: false,
      mdm_free: false,
      firmware_password_off: false,
      functional_results: defaultFunctionalResults(),
    }),
    supabase.from('unit_financials').insert({ unit_id: unit.id, cost_price: opts.cost_price ?? 0 }),
    supabase.from('audit_log').insert({
      unit_id: unit.id,
      actor_name: 'dev-owner',
      source,
      field: 'status',
      new_value: 'draft',
      reason: source === 'assistant' ? 'Unit added via AI assistant' : 'Unit created at intake start',
    }),
  ]);

  return { unit };
}
