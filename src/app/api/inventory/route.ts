import { toAppStorageUrl } from '@/lib/media/storage-url';
import { NextResponse } from 'next/server';
import { calculateDaysInStock } from '@/lib/format/currency';
import { getSupabaseServerClient } from '@/lib/supabase/server';
import { parseConditionFilter } from '@/lib/units/condition';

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
  const limit = Math.min(Number(searchParams.get('limit') || 500), 1000);
  const condition = parseConditionFilter(searchParams.get('condition'));
  // Paged mode (Stock page): ?page=1&pageSize=20 returns one page plus the total count.
  const page = Math.max(1, Math.floor(Number(searchParams.get('page')) || 0));
  const paged = searchParams.has('page');
  const pageSize = Math.min(Math.max(Math.floor(Number(searchParams.get('pageSize')) || 20), 1), 100);

  const supabase = getSupabaseServerClient();
  // Release expired holds on read too, so it works even where pg_cron is unavailable
  await supabase.rpc('release_expired_reservations');
  let query = supabase
    .from('units')
    .select(
      '*, supplier:suppliers(id, name), unit_financials(cost_price), unit_photos(id, display_path, is_cover, kind)',
      paged ? { count: 'exact' } : undefined,
    )
    .order('created_at', { ascending: false })
    .order('id', { ascending: true });
  query = paged ? query.range((page - 1) * pageSize, page * pageSize - 1) : query.limit(limit);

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
  if (condition === 'new') query = query.eq('condition_grade', 'sealed');
  if (condition === 'used') query = query.or('condition_grade.is.null,condition_grade.neq.sealed');
  // Filtered in the query (not after it) so page counts stay right.
  if (minDays && Number(minDays) > 0) {
    query = query.lte('received_at', new Date(Date.now() - Number(minDays) * 86_400_000).toISOString());
  }
  if (q) {
    query = query.or(
      `serial_number.ilike.%${q}%,internal_code.ilike.%${q}%,model_family.ilike.%${q}%,chip.ilike.%${q}%`,
    );
  }

  const { data, error, count } = await query;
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
    });

  if (paged) {
    const total = count ?? enriched.length;
    return NextResponse.json({ units: enriched, total, page, pageSize, pages: Math.max(1, Math.ceil(total / pageSize)) });
  }
  return NextResponse.json({ units: enriched });
}
