/**
 * Load the collected market data (data/market/*.csv) into the LOCAL database
 * as clearly tagged demo stock, plus market reference prices.
 *
 *   node --experimental-strip-types scripts/seed-market-demo.ts          # load (replaces earlier demo rows)
 *   node --experimental-strip-types scripts/seed-market-demo.ts --undo   # remove every demo row
 *
 * Every demo unit has a serial starting with "DEMO-", a supplier named "DEMO · …"
 * and notes starting with "DEMO market data". Refuses to run against a non-local database.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { createClient } from '@supabase/supabase-js';
// @ts-expect-error -- Node strips types and needs the .ts extension; the Next build never imports this file
import { NEW_MACBOOKS } from '../src/lib/catalogue/new-macbooks.ts';

const root = path.resolve(import.meta.dirname, '..');
const env = Object.fromEntries(
  readFileSync(path.join(root, '.env.local'), 'utf8')
    .split('\n')
    .filter((l) => /^[A-Z_]+=/.test(l))
    .map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1).trim()]),
);
const url = env.NEXT_PUBLIC_SUPABASE_URL ?? '';
if (!/^http:\/\/(127\.0\.0\.1|localhost):/.test(url)) {
  console.error(`Refusing to run: ${url || 'no URL'} is not the local database.`);
  process.exit(1);
}
const db = createClient(url, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });

const DATASET = 'dataset:market-2026-12-12';
const SUPPLIER_USED = 'DEMO · Bikroy used listings';
const SUPPLIER_NEW = 'DEMO · BD retail new prices';

function readCsv(file: string): Record<string, string>[] {
  const text = readFileSync(path.join(root, 'data/market', file), 'utf8').trim();
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; }
    else if (c !== '\r') cell += c;
  }
  row.push(cell);
  rows.push(row);
  const [head, ...body] = rows;
  return body.map((r) => Object.fromEntries(head.map((h, i) => [h, r[i] ?? ''])));
}

const num = (v: string) => (v === '' ? null : Number(v));
const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : Math.round((s[m - 1] + s[m]) / 2);
};

/** Condition from the seller's own words; "not stated" defaults to grade B. */
function usedGrade(notes: string, faulty: boolean) {
  const n = notes.toLowerCase();
  if (faulty) return 'grade_c';
  if (/dent|crack/.test(n)) return 'grade_b';
  if (/like new|brand new condition|showroom|pristine|spotless|battery health:? 100%/.test(n)) return 'mint';
  if (/fresh|no scratches|with full box|with box/.test(n)) return 'grade_a';
  return 'grade_b';
}

/** Match a retail row to the app's sealed catalogue (product + chip variant). */
function catalogueMatch(r: Record<string, string>) {
  const size = Number(r.display_in);
  const touch = size > 16.25 || /PROLED/i.test(r.availability);
  const [cpu, gpu] = [r.cores.match(/(\d+)C CPU/)?.[1], r.cores.match(/(\d+)C GPU/)?.[1]].map((x) => (x ? Number(x) : null));
  const ram = num(r.ram_gb);
  const storage = num(r.storage_gb);
  for (const p of NEW_MACBOOKS) {
    if (p.family !== r.model_family) continue;
    if (Math.round(p.display_in) !== Math.round(Math.min(size, 16.2))) continue;
    if (p.id.endsWith('-xdr') !== touch) continue;
    const v = p.variants.find(
      (x) =>
        x.chip === r.chip &&
        (cpu == null || x.cpu === cpu) &&
        (gpu == null || x.gpu === gpu) &&
        (ram == null || x.ram.includes(ram)) &&
        (storage == null || x.storage.includes(storage)),
    );
    if (v) return { product: p, variant: v };
  }
  return null;
}

async function undo() {
  const { data: units } = await db.from('units').select('id').like('serial_number', 'DEMO-%');
  const ids = (units ?? []).map((u) => u.id);
  for (let i = 0; i < ids.length; i += 100) await db.from('units').delete().in('id', ids.slice(i, i + 100));
  await db.from('suppliers').delete().in('name', [SUPPLIER_USED, SUPPLIER_NEW]);
  await db.from('market_prices').delete().eq('model_used', DATASET);
  console.log(`Removed ${ids.length} demo units, the demo suppliers and dataset market prices.`);
}

async function supplier(name: string, notes: string) {
  const { data } = await db.from('suppliers').insert({ name, notes }).select('id').single();
  return data!.id as string;
}

async function addUnit(specs: Record<string, unknown>, supplierId: string, marketPrice: number | null) {
  const { data: code, error: codeErr } = await db.rpc('next_internal_code');
  if (codeErr) throw codeErr;
  const { data: unit, error } = await db
    .from('units')
    .insert({ ...specs, internal_code: String(code), supplier_id: supplierId, status: 'draft', market_price: marketPrice })
    .select('id')
    .single();
  if (error) throw new Error(`${specs.serial_number}: ${error.message}`);
  // Demo rows are not physically inspected; locks are marked clear only so they can be listed For sale.
  await Promise.all([
    db.from('unit_checks').insert({ unit_id: unit.id, activation_lock_off: true, mdm_free: true, firmware_password_off: true, functional_results: [] }),
    db.from('unit_financials').insert({ unit_id: unit.id, cost_price: 0 }),
  ]);
  const { error: pubErr } = await db.from('units').update({ status: 'published' }).eq('id', unit.id);
  if (pubErr) throw new Error(`${specs.serial_number}: ${pubErr.message}`);
  await db.from('audit_log').insert({
    unit_id: unit.id,
    field: 'status',
    new_value: 'published',
    reason: 'DEMO market data loaded by scripts/seed-market-demo.ts',
  });
}

async function load() {
  await undo();
  const used = readCsv('used_listings_bikroy.csv');
  const fresh = readCsv('new_prices_bd_retail.csv');
  const usedSup = await supplier(SUPPLIER_USED, 'Demo data: asking prices from public Bikroy ads, 12 Dec 2026. Not owned stock.');
  const newSup = await supplier(SUPPLIER_NEW, 'Demo data: retail prices from Apple Gadgets, Star Tech, Tech Land and Bikroy shops, 12 Dec 2026. Not owned stock.');

  for (const r of used) {
    const faulty = r.faulty === 'yes';
    await addUnit(
      {
        serial_number: `DEMO-${r.id}`,
        model_family: r.model_family,
        display_in: num(r.display_in),
        release_label: r.year,
        chip: r.chip,
        ram_gb: num(r.ram_gb),
        storage_gb: num(r.storage_gb),
        max_capacity_pct: num(r.battery_pct),
        cycle_count: num(r.cycle_count),
        condition_grade: usedGrade(r.notes, faulty),
        selling_price: Number(r.asking_price_bdt),
        notes: `DEMO market data (${r.id}, Bikroy, ${r.location}). ${r.notes ? `Seller: ${r.notes}. ` : ''}${r.url}`,
      },
      usedSup,
      null,
    );
  }

  const groups = new Map<string, { label: string; prices: number[]; sources: { name: string; url: string; price: number }[] }>();
  let matched = 0;
  for (const r of fresh) {
    const m = catalogueMatch(r);
    if (m) matched++;
    const price = Number(r.price_bdt);
    await addUnit(
      {
        serial_number: `DEMO-${r.id}`,
        model_id: m?.product.model_id ?? null,
        model_family: r.model_family === 'MacBook Neo' ? 'MacBook' : r.model_family,
        display_in: num(r.display_in),
        release_label: m?.product.release_label ?? null,
        chip: r.chip,
        cpu_cores: m?.variant.cpu ?? num(r.cores.match(/(\d+)C CPU/)?.[1] ?? ''),
        gpu_cores: m?.variant.gpu ?? num(r.cores.match(/(\d+)C GPU/)?.[1] ?? ''),
        ram_gb: num(r.ram_gb),
        storage_gb: num(r.storage_gb),
        condition_grade: 'sealed',
        accessories: ['box', 'charger', 'cable'],
        selling_price: price,
        notes: `DEMO market data (${r.id}, ${r.seller}, ${r.availability}). ${r.url}`,
      },
      newSup,
      price,
    );
    if (r.ram_gb && r.storage_gb) {
      const key = m ? [m.product.id, m.variant.id, r.ram_gb, r.storage_gb].join('|') : ['retail', r.model_family, r.display_in, r.chip, r.ram_gb, r.storage_gb].join('|');
      const label = `${r.model_family} ${r.display_in}-inch ${r.chip}, ${r.ram_gb} GB, ${Number(r.storage_gb) >= 1024 ? `${Number(r.storage_gb) / 1024} TB` : `${r.storage_gb} GB`}`;
      const g = groups.get(key) ?? { label, prices: [], sources: [] };
      g.prices.push(price);
      g.sources.push({ name: r.seller, url: r.url, price });
      groups.set(key, g);
    }
  }

  // Used reference prices per configuration (non-faulty asking prices)
  for (const r of used.filter((x) => x.faulty !== 'yes' && x.ram_gb && x.storage_gb)) {
    const key = ['used', r.model_family, r.chip, r.ram_gb, r.storage_gb].join('|');
    const label = `Used ${r.model_family} ${r.chip}, ${r.ram_gb} GB, ${r.storage_gb} GB (asking)`;
    const g = groups.get(key) ?? { label, prices: [], sources: [] };
    g.prices.push(Number(r.asking_price_bdt));
    g.sources.push({ name: 'Bikroy', url: r.url, price: Number(r.asking_price_bdt) });
    groups.set(key, g);
  }

  const rows = [...groups].map(([config_key, g]) => ({
    config_key,
    label: g.label,
    price: median(g.prices),
    low: Math.min(...g.prices),
    high: Math.max(...g.prices),
    sources: g.sources,
    note: `${g.prices.length} price${g.prices.length > 1 ? 's' : ''} collected 12 Dec 2026${config_key.startsWith('used|') ? '; asking prices, not sale prices' : ''}`,
    model_used: DATASET,
    fetched_at: new Date('2026-12-12T12:00:00+06:00').toISOString(),
  }));
  // Do not overwrite a price the owner looked up in the app
  const { data: existing } = await db.from('market_prices').select('config_key').in('config_key', rows.map((r) => r.config_key));
  const taken = new Set((existing ?? []).map((e) => e.config_key));
  const fresh_rows = rows.filter((r) => !taken.has(r.config_key));
  const { error } = await db.from('market_prices').insert(fresh_rows);
  if (error) throw error;

  console.log(`Loaded ${used.length} used + ${fresh.length} new demo units (${matched} new matched to the catalogue).`);
  console.log(`Saved ${fresh_rows.length} market reference prices (${rows.length - fresh_rows.length} skipped: already looked up in the app).`);
}

await (process.argv.includes('--undo') ? undo() : load());
