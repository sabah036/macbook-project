import { toAppStorageUrl } from '@/lib/media/storage-url';
import { NextResponse } from 'next/server';
import { calculateDaysInStock } from '@/lib/format/currency';
import { getSupabaseServerClient } from '@/lib/supabase/server';

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const q = searchParams.get('q')?.trim();
  const status = searchParams.get('status');
  const chip = searchParams.get('chip');
  const ram = searchParams.get('ram');
  const storage = searchParams.get('storage');
  const supplierId = searchParams.get('supplierId');
  const minPrice = searchParams.get('minPrice');
  const maxPrice = searchParams.get('maxPrice');
  const minDays = searchParams.get('minDays');
  const limit = Number(searchParams.get('limit') || 100);

  const supabase = getSupabaseServerClient();
  // Release expired holds on read too, so it works even where pg_cron is unavailable
  await supabase.rpc('release_expired_reservations');
  let query = supabase
    .from('units')
    .select(
      '*, supplier:suppliers(id, name), unit_financials(cost_price), unit_photos(id, display_path, is_cover, kind)',
    )
    .order('created_at', { ascending: false })
    .limit(limit);

  // status may be a comma list, e.g. "published,reserved" for what's actually for sale
  if (status && status !== 'all') {
    const list = status.split(',').map((x) => x.trim()).filter(Boolean);
    query = list.length > 1 ? query.in('status', list) : query.eq('status', list[0]);
  } else if (!status) {
    query = query.neq('status', 'archived');
  }

  if (chip) query = query.ilike('chip', `%${chip}%`);
  if (ram) query = query.eq('ram_gb', Number(ram));
  if (storage) query = query.eq('storage_gb', Number(storage));
  if (supplierId) query = query.eq('supplier_id', supplierId);
  if (minPrice) query = query.gte('selling_price', Number(minPrice));
  if (maxPrice) query = query.lte('selling_price', Number(maxPrice));
  if (q) {
    query = query.or(
      `serial_number.ilike.%${q}%,internal_code.ilike.%${q}%,model_family.ilike.%${q}%,chip.ilike.%${q}%`,
    );
  }

  const { data, error } = await query;
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const enriched = (data ?? [])
    .map((u) => {
      const fin = Array.isArray(u.unit_financials)
        ? u.unit_financials[0]
        : u.unit_financials;
      return {
        ...u,
        unit_photos: (u.unit_photos ?? []).map((p: { display_path: string | null }) => ({
          ...p,
          display_path: toAppStorageUrl(p.display_path),
        })),
        cost_price: fin?.cost_price ?? 0,
        days_in_stock: calculateDaysInStock(u.received_at),
      };
    })
    .filter((u) => (minDays ? u.days_in_stock >= Number(minDays) : true));

  return NextResponse.json({ units: enriched });
}
