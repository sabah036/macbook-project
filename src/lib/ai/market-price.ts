import { google } from '@ai-sdk/google';
import { generateText } from 'ai';
import { findNewMac, type SealedConfig } from '@/lib/catalogue/new-macbooks';
import { formatStorageLabel } from '@/lib/listings/template-builder';
import { getActiveProviderName } from '@/lib/ai/provider';

export interface MarketPrice {
  config_key: string;
  label: string;
  price: number | null;
  low: number | null;
  high: number | null;
  sources: { name: string; url?: string; price?: number | null }[];
  note: string | null;
  model_used: string | null;
  fetched_at: string;
}

export type PriceConfig = Omit<SealedConfig, 'colour'>;

export function marketKey(c: PriceConfig) {
  return [c.productId, c.variantId, c.ram_gb, c.storage_gb].join('|');
}

export function marketLabel(c: PriceConfig) {
  const product = findNewMac(c.productId);
  const variant = product?.variants.find((v) => v.id === c.variantId);
  if (!product || !variant || !variant.ram.includes(c.ram_gb) || !variant.storage.includes(c.storage_gb)) return null;
  const xdr = product.id.endsWith('-xdr') ? ' PROLED XDR' : '';
  return `${product.family} ${Math.floor(product.display_in)}-inch${xdr} ${variant.chip} (${variant.cpu}-core CPU, ${variant.gpu}-core GPU), ${c.ram_gb} GB memory, ${formatStorageLabel(c.storage_gb)} SSD, ${product.year}`;
}

/** Reads the model's JSON answer; adds grounding links it didn't list. Exported for tests. */
export function parseMarketAnswer(
  text: string,
  grounding: { sourceType: string; url?: string; title?: string }[] = [],
) {
  const json = text.match(/\{[\s\S]*\}/)?.[0];
  if (!json) return null;
  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(json);
  } catch {
    return null;
  }
  const listed = Array.isArray(parsed.sources) ? (parsed.sources as Record<string, unknown>[]) : [];
  const sources: MarketPrice['sources'] = listed
    .map((s) => ({
      name: String(s.name ?? '').slice(0, 60),
      url: typeof s.url === 'string' && /^https?:\/\//.test(s.url) ? s.url : undefined,
      price: num(s.price),
    }))
    .filter((s) => s.name)
    .slice(0, 6);
  for (const g of grounding) {
    if (g.sourceType === 'url' && g.url && sources.length < 6 && !sources.some((x) => x.url === g.url)) {
      let host = g.url;
      try {
        host = new URL(g.url).hostname;
      } catch {}
      sources.push({ name: (g.title || host).slice(0, 60), url: g.url, price: null });
    }
  }
  const prices = sources.map((s) => s.price).filter((p): p is number => p != null);
  const price = num(parsed.price) ?? (prices.length ? prices.sort((x, y) => x - y)[Math.floor(prices.length / 2)] : null);
  if (price == null && !prices.length) return null;
  return {
    price,
    low: num(parsed.low) ?? (prices.length ? Math.min(...prices) : price),
    high: num(parsed.high) ?? (prices.length ? Math.max(...prices) : price),
    sources,
    note: typeof parsed.note === 'string' ? parsed.note.slice(0, 200) : null,
  };
}

const num = (v: unknown) => {
  const n = typeof v === 'string' ? Number(v.replace(/[^\d.]/g, '')) : Number(v);
  return Number.isFinite(n) && n > 1000 ? Math.round(n) : null;
};

/**
 * Asks Gemini, grounded in Google Search, for today's price of a brand-new sealed
 * MacBook in Bangladesh. Only called when the owner taps "Check market price".
 */
export async function lookupMarketPrice(c: PriceConfig): Promise<Omit<MarketPrice, 'fetched_at'> | { error: string }> {
  if (getActiveProviderName() !== 'google') {
    return { error: 'Market price lookup needs the Google (Gemini) AI provider.' };
  }
  const label = marketLabel(c);
  if (!label) return { error: 'Unknown MacBook configuration' };

  const prompt = `Find today's retail price in Bangladesh (BDT) for a BRAND-NEW, SEALED ${label}.
Search Bangladeshi sellers such as Apple Gadgets, Star Tech, Gadget & Gear, Ryans, Techland BD, Sumash Tech, Computer Village, Daraz.
Only use prices for exactly this chip, memory and storage (not other configurations, not used/refurbished).
Reply with ONLY this JSON, no other text:
{"price": typical price as a number, "low": lowest price found, "high": highest price found,
 "sources": [{"name": "shop name", "url": "product page", "price": number}],
 "note": "one short line, e.g. how many shops listed it or if it was hard to find"}
Use null for anything you could not find.`;

  const candidates = [process.env.AI_MARKET_MODEL || 'gemini-3.5-flash', 'gemini-3.5-flash-lite', 'gemini-flash-latest'];
  let lastError = 'No answer';
  for (const name of [...new Set(candidates)]) {
    try {
      const result = await generateText({
        model: google(name),
        tools: { google_search: google.tools.googleSearch({}) },
        prompt,
        maxRetries: 0,
      });
      const parsed = parseMarketAnswer(result.text, result.sources ?? []);
      if (!parsed) {
        lastError = 'The AI did not return a price';
        continue;
      }
      return { config_key: marketKey(c), label, ...parsed, model_used: `google:${name}` };
    } catch (err) {
      lastError = err instanceof Error ? err.message : String(err);
      if (!/quota|rate|429|503|overload|unavailable|not found|404/i.test(lastError)) break;
    }
  }
  if (/quota|429|rate/i.test(lastError)) {
    return { error: 'The free AI limit is used up for now. Try again later, or enter the market price yourself.' };
  }
  return { error: `Could not check the market price: ${lastError.slice(0, 160)}` };
}
