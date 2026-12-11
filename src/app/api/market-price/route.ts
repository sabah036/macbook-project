import { NextResponse } from 'next/server';
import { getSupabaseServerClient } from '@/lib/supabase/server';
import { lookupMarketPrice, marketKey, marketLabel, type PriceConfig } from '@/lib/ai/market-price';

export const maxDuration = 60;

function readConfig(src: URLSearchParams | Record<string, unknown>): PriceConfig {
  const get = (k: string) => (src instanceof URLSearchParams ? src.get(k) : (src[k] as string | number | undefined));
  return {
    productId: String(get('productId') ?? ''),
    variantId: String(get('variantId') ?? ''),
    ram_gb: Number(get('ram_gb')),
    storage_gb: Number(get('storage_gb')),
  };
}

/** Last saved market price for a config. Never calls the AI. */
export async function GET(req: Request) {
  const c = readConfig(new URL(req.url).searchParams);
  const { data } = await getSupabaseServerClient()
    .from('market_prices')
    .select('*')
    .eq('config_key', marketKey(c))
    .maybeSingle();
  return NextResponse.json({ price: data ?? null });
}

/** Look the price up now (owner tapped the button) and save it. */
export async function POST(req: Request) {
  const c = readConfig((await req.json().catch(() => ({}))) as Record<string, unknown>);
  if (!marketLabel(c)) return NextResponse.json({ error: 'Pick chip, memory and storage first' }, { status: 400 });

  const result = await lookupMarketPrice(c);
  if ('error' in result) return NextResponse.json({ error: result.error }, { status: 502 });

  const { data, error } = await getSupabaseServerClient()
    .from('market_prices')
    .upsert({ ...result, fetched_at: new Date().toISOString() }, { onConflict: 'config_key' })
    .select('*')
    .single();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ price: data });
}
