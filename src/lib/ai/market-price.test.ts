import { describe, expect, it } from 'vitest';
import { marketKey, marketLabel, parseMarketAnswer } from '@/lib/ai/market-price';

describe('parseMarketAnswer', () => {
  it('reads the JSON even with text around it, and keeps shop prices', () => {
    const r = parseMarketAnswer(
      'Here you go:\n```json\n{"price": "1,42,000", "low": 139000, "high": 148000, "sources": [{"name": "Apple Gadgets", "url": "https://applegadgetsbd.com/x", "price": 142000}], "note": "3 shops"}\n```',
    );
    expect(r).toMatchObject({ price: 142000, low: 139000, high: 148000, note: '3 shops' });
    expect(r?.sources[0]).toEqual({ name: 'Apple Gadgets', url: 'https://applegadgetsbd.com/x', price: 142000 });
  });

  it('falls back to the middle shop price and adds grounding links', () => {
    const r = parseMarketAnswer(
      '{"price": null, "sources": [{"name":"A","price":150000},{"name":"B","price":140000},{"name":"C","price":145000}]}',
      [{ sourceType: 'url', url: 'https://www.startech.com.bd/m4', title: 'Star Tech' }],
    );
    expect(r?.price).toBe(145000);
    expect(r?.low).toBe(140000);
    expect(r?.high).toBe(150000);
    expect(r?.sources.at(-1)).toEqual({ name: 'Star Tech', url: 'https://www.startech.com.bd/m4', price: null });
  });

  it('returns null when no price was found or the reply is not JSON', () => {
    expect(parseMarketAnswer('{"price": null, "sources": []}')).toBeNull();
    expect(parseMarketAnswer('Sorry, I could not find it.')).toBeNull();
  });
});

describe('marketLabel', () => {
  it('describes a valid config and rejects impossible ones', () => {
    const c = { productId: 'mba13-m4', variantId: 'm4-10-8', ram_gb: 16, storage_gb: 256 };
    expect(marketLabel(c)).toBe('MacBook Air 13-inch M4 (10-core CPU, 8-core GPU), 16 GB memory, 256 GB SSD, 2025');
    expect(marketKey(c)).toBe('mba13-m4|m4-10-8|16|256');
    expect(marketLabel({ ...c, ram_gb: 8 })).toBeNull();
  });
});
