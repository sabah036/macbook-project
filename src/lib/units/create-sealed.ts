import { readFile } from 'node:fs/promises';
import path from 'node:path';
import type { SupabaseClient } from '@supabase/supabase-js';
import { productImage, resolveSealedConfig, type SealedConfig } from '@/lib/catalogue/new-macbooks';
import {
  buildConfigKey,
  buildListingDescription,
  buildListingTitle,
} from '@/lib/listings/template-builder';
import { createDraftUnit } from '@/lib/units/create-unit';

export interface SealedInput extends SealedConfig {
  selling_price: number;
  cost_price?: number | null;
  /** Market price the owner saw when listing (looked up or typed) */
  market_price?: number | null;
  /** One entry per MacBook; blank serials are allowed (quantity = serials.length) */
  serials: (string | null)[];
  supplier_id?: string | null;
  notes?: string | null;
  source?: 'app' | 'assistant';
}

export const SERIAL_RE = /^[A-Z0-9]{8,14}$/;

export function cleanSerials(serials: (string | null | undefined)[]) {
  return serials.map((s) => (s ? String(s).trim().toUpperCase().replace(/\s+/g, '') : null) || null);
}

/** Validation shared by the API route and the assistant tool. */
export async function validateSealed(supabase: SupabaseClient, input: SealedInput) {
  const resolved = resolveSealedConfig(input);
  if (!resolved.ok) return { error: resolved.error };
  if (!Number.isFinite(input.selling_price) || input.selling_price <= 0) return { error: 'Enter a selling price' };
  const serials = cleanSerials(input.serials);
  if (serials.length < 1 || serials.length > 20) return { error: 'Add between 1 and 20 MacBooks at a time' };
  const filled = serials.filter(Boolean) as string[];
  const bad = filled.find((s) => !SERIAL_RE.test(s));
  if (bad) return { error: `"${bad}" doesn't look like an Apple serial (8–14 letters and digits)` };
  if (new Set(filled).size !== filled.length) return { error: 'The same serial is entered twice' };
  if (filled.length) {
    const { data: dups } = await supabase.from('units').select('serial_number, internal_code').in('serial_number', filled);
    if (dups?.length) return { error: `Serial ${dups[0].serial_number} is already in the system (${dups[0].internal_code})` };
  }
  return { ...resolved, serials };
}

/**
 * Brand-new sealed MacBooks: no spec photos or inspection. Each unit gets the
 * picked config, Apple's product image as its cover, and goes straight to "For sale".
 */
export async function createSealedUnits(supabase: SupabaseClient, input: SealedInput) {
  const v = await validateSealed(supabase, input);
  if ('error' in v) return { error: v.error };
  const { product, variant, serials } = v;

  const imagePath = productImage(product, input.colour);
  const image = await readFile(path.join(process.cwd(), 'public', imagePath));
  const source = input.source ?? 'app';
  const created: { id: string; internal_code: string; serial_number: string | null }[] = [];

  for (const serial of serials) {
    const specs = {
      model_id: product.model_id,
      model_family: product.family,
      display_in: product.display_in,
      release_label: product.release_label,
      chip: variant.chip,
      cpu_cores: variant.cpu,
      gpu_cores: variant.gpu,
      ram_gb: input.ram_gb,
      storage_gb: input.storage_gb,
      colour: input.colour,
      serial_number: serial,
      condition_grade: 'sealed' as const,
      charger_w: variant.charger_w,
      accessories: ['box', 'charger', 'cable'],
      selling_price: Math.round(input.selling_price),
      market_price: input.market_price ? Math.round(input.market_price) : null,
      notes: input.notes?.trim() || null,
    };
    const res = await createDraftUnit(supabase, {
      supplier_id: input.supplier_id ?? null,
      specs,
      cost_price: input.cost_price ?? 0,
      source,
    });
    if (!res.unit) return { error: res.error ?? 'Could not save', created };
    const unit = res.unit;

    // Factory-sealed: nothing to inspect. Locks are clear by definition, which the publish trigger requires.
    await supabase
      .from('unit_checks')
      .update({
        activation_lock_off: true,
        mdm_free: true,
        firmware_password_off: true,
        functional_results: [],
        checked_at: new Date().toISOString(),
      })
      .eq('unit_id', unit.id);

    const objectPath = `${unit.id}/product-apple-${product.body}-${input.colour.toLowerCase().replace(/\W+/g, '-')}.jpg`;
    const up = await supabase.storage
      .from('product-photos')
      .upload(objectPath, image, { contentType: 'image/jpeg', upsert: true });
    if (!up.error) {
      await supabase.from('unit_photos').insert({
        unit_id: unit.id,
        original_path: objectPath,
        display_path: supabase.storage.from('product-photos').getPublicUrl(objectPath).data.publicUrl,
        kind: 'product',
        sort_order: 0,
        is_cover: true,
        original_bytes: image.byteLength,
      });
    }

    const merged = { ...unit, ...specs };
    const configKey = buildConfigKey(merged);
    const { data: listing } = await supabase
      .from('listings')
      .upsert(
        { config_key: configKey, slug: configKey, title: buildListingTitle(merged), description: buildListingDescription(merged) },
        { onConflict: 'config_key' },
      )
      .select('id')
      .single();

    const { error: pubErr } = await supabase
      .from('units')
      .update({ status: 'published', listing_id: listing?.id ?? null })
      .eq('id', unit.id);
    if (pubErr) return { error: pubErr.message, created };

    await supabase.from('audit_log').insert({
      unit_id: unit.id,
      actor_name: 'dev-owner',
      source,
      field: 'status',
      old_value: 'draft',
      new_value: 'published',
      reason: 'Brand-new sealed MacBook listed from catalogue',
    });
    created.push({ id: unit.id, internal_code: unit.internal_code, serial_number: serial });
  }

  return { created, product, variant };
}
