import type { SupabaseClient } from '@supabase/supabase-js';
import type { StockUnit } from '@/lib/recommend/buyer';

/** Columns TOPSIS needs. Only what a buyer can actually buy: For sale. */
export const STOCK_FIELDS =
  'id, internal_code, model_family, display_in, chip, cpu_cores, gpu_cores, ram_gb, storage_gb, max_capacity_pct, cycle_count, condition_grade, selling_price, discount_price, colour, release_label';

export async function loadSellableStock(supabase: SupabaseClient) {
  const { data, error } = await supabase.from('units').select(STOCK_FIELDS).eq('status', 'published').limit(500);
  return { units: (data ?? []) as (StockUnit & { colour: string | null; release_label: string | null })[], error: error?.message };
}
