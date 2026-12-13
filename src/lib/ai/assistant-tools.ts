import { tool } from 'ai';
import { z } from 'zod';
import { MAC_MODELS } from '@/lib/catalogue/mac-models';
import { NEW_MACBOOKS } from '@/lib/catalogue/new-macbooks';
import { validateSealed } from '@/lib/units/create-sealed';
import { conditionKind, conditionLabel } from '@/lib/units/condition';
import { formatStorageLabel } from '@/lib/listings/template-builder';
import { calculateDaysInStock, formatBDT } from '@/lib/format/currency';
import { buildListingTitle } from '@/lib/listings/template-builder';
import { getSupabaseServerClient } from '@/lib/supabase/server';
import type { ConditionGrade, UnitStatus } from '@/types/inventory';
import { matchCatalogueModel, normalizeChipName } from '@/lib/validation/spec-validator';
import { USE_CASES, recommendForBuyer, type UseCase } from '@/lib/recommend/buyer';
import { loadSellableStock } from '@/lib/recommend/load-stock';
import { normalizeIdentifier } from '@/lib/ai/identifier';

/** Owner rule: a used MacBook's draft exists only after its first photo. */
const USED_NEEDS_PHOTO = true;

const UNIT_FIELDS =
  'id, internal_code, serial_number, model_family, display_in, chip, ram_gb, storage_gb, release_label, selling_price, discount_price, condition_grade, notes, status, received_at';

/** Plain-English status, matching what the app shows */
export const STATUS_LABEL: Record<string, string> = {
  draft: 'In intake (not published)',
  ready: 'In intake (not published)',
  published: 'For sale',
  reserved: 'On hold',
  sold: 'Sold',
  returned: 'Returned',
  archived: 'Archived',
};

const CHANNEL_LABEL: Record<string, string> = {
  walk_in: 'Walk-in',
  website: 'Website',
  facebook: 'Facebook',
};

/** Strip characters that have meaning inside a PostgREST or() filter */
function safe(text: string) {
  return text.replace(/[,()*%\\:"']/g, ' ').trim();
}

type UnitRow = {
  id: string;
  internal_code: string;
  serial_number: string | null;
  model_family: string | null;
  display_in: number | null;
  chip: string | null;
  ram_gb: number | null;
  storage_gb: number | null;
  release_label: string | null;
  selling_price: number | null;
  discount_price: number | null;
  condition_grade: ConditionGrade | null;
  notes: string | null;
  status: UnitStatus;
  received_at: string;
};

export function createAssistantTools() {
  const supabase = getSupabaseServerClient();

  /**
   * Exact serial / MB-code match first (the common case: the owner reads it
   * off the machine), then a fuzzy match on model text.
   */
  async function findUnits(rawQuery: string, excludeStatuses: string[] = []) {
    const query = safe(normalizeIdentifier(rawQuery));
    if (!query) return { matches: [] as UnitRow[] };
    const base = () => {
      let q = supabase.from('units').select(UNIT_FIELDS).limit(6);
      for (const s of excludeStatuses) q = q.neq('status', s);
      return q;
    };
    const exact = await base().or(`serial_number.ilike.${query},internal_code.ilike.${query}`);
    if (exact.error) return { error: exact.error.message };
    if (exact.data && exact.data.length > 0) return { matches: exact.data as UnitRow[] };

    const fuzzy = await base().or(
      `serial_number.ilike.%${query}%,internal_code.ilike.%${query}%,model_family.ilike.%${query}%,chip.ilike.%${query}%`,
    );
    if (fuzzy.error) return { error: fuzzy.error.message };
    return { matches: (fuzzy.data ?? []) as UnitRow[] };
  }

  const candidate = (u: UnitRow) => ({
    id: u.id,
    internal_code: u.internal_code,
    serial_number: u.serial_number,
    title: buildListingTitle(u),
    status: STATUS_LABEL[u.status] ?? u.status,
    condition: conditionLabel(u.condition_grade).label,
    price: formatBDT(u.selling_price),
  });

  async function queueAction(
    toolName: string,
    unitIds: string[],
    payload: Record<string, unknown>,
    before: Record<string, unknown>,
  ) {
    const { data, error } = await supabase
      .from('pending_assistant_actions')
      .insert({ tool_name: toolName, target_unit_ids: unitIds, payload, before_snapshot: before })
      .select('id')
      .single();
    return { actionId: data?.id as string | undefined, error: error?.message };
  }

  return {
    check_serial: tool({
      description:
        'Look up ONE MacBook by its serial number or MB-code and say whether it is sold, for sale, on hold or still in intake. If sold, includes the sale (price, date, channel, customer). Use this for "is <serial> sold?" questions.',
      inputSchema: z.object({
        identifier: z.string().describe('Serial number (e.g. C02XYZ123ABC) or MB-YYMM-NNN code'),
      }),
      execute: async ({ identifier }) => {
        const id = safe(normalizeIdentifier(identifier));
        const { data, error } = await supabase
          .from('units')
          .select(`${UNIT_FIELDS}, sales(sold_price, sold_at, channel, payment_method, customer_name)`)
          .or(`serial_number.ilike.${id},internal_code.ilike.${id}`)
          .maybeSingle();
        if (error) return { error: error.message };
        if (!data) {
          return {
            status: 'not_found',
            message: `No MacBook with serial or code "${identifier}" is in the system.`,
          };
        }
        const sales = (Array.isArray(data.sales) ? data.sales : data.sales ? [data.sales] : []) as {
          sold_price: number;
          sold_at: string;
          channel: string;
          payment_method: string | null;
          customer_name: string | null;
        }[];
        const lastSale = sales.sort((a, b) => b.sold_at.localeCompare(a.sold_at))[0];
        return {
          status: 'found',
          unit: {
            id: data.id,
            internal_code: data.internal_code,
            serial_number: data.serial_number,
            title: buildListingTitle(data),
            status: STATUS_LABEL[data.status] ?? data.status,
            is_sold: data.status === 'sold',
            price: formatBDT(data.selling_price),
            days_in_stock: calculateDaysInStock(data.received_at),
          },
          sale:
            data.status === 'sold' && lastSale
              ? {
                  sold_price: formatBDT(lastSale.sold_price),
                  sold_on: lastSale.sold_at.slice(0, 10),
                  channel: CHANNEL_LABEL[lastSale.channel] ?? lastSale.channel,
                  payment: lastSale.payment_method,
                  customer: lastSale.customer_name,
                }
              : null,
        };
      },
    }),

    search_units: tool({
      description:
        'Search MacBooks by model, chip, RAM, storage, status or max price. Status "published" means for sale, "reserved" means on hold, "draft"/"ready" means still in intake.',
      inputSchema: z.object({
        query: z.string().optional().describe('Serial, MB-code or model text'),
        chip: z.string().optional(),
        ram_gb: z.number().optional(),
        storage_gb: z.number().optional(),
        status: z
          .enum(['draft', 'ready', 'published', 'reserved', 'sold', 'returned', 'archived'])
          .optional(),
        max_price: z.number().optional(),
        condition: z
          .enum(['new', 'used'])
          .optional()
          .describe('new = brand-new sealed only; used = pre-owned (used) only'),
      }),
      execute: async (params) => {
        // The same filters on two queries: one page of units to show, and the price of every match,
        // so the reply gives the true total and price range rather than those of the page shown.
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const filter = (q: any) => {
          q = params.status ? q.eq('status', params.status) : q.neq('status', 'archived');
          if (params.chip) q = q.ilike('chip', `%${safe(params.chip)}%`);
          if (params.ram_gb) q = q.eq('ram_gb', params.ram_gb);
          if (params.storage_gb) q = q.eq('storage_gb', params.storage_gb);
          if (params.max_price) q = q.lte('selling_price', params.max_price);
          if (params.condition === 'new') q = q.eq('condition_grade', 'sealed');
          if (params.condition === 'used') q = q.or('condition_grade.is.null,condition_grade.neq.sealed');
          if (params.query) {
            const s = safe(params.query);
            q = q.or(
              `serial_number.ilike.%${s}%,internal_code.ilike.%${s}%,model_family.ilike.%${s}%,chip.ilike.%${s}%`,
            );
          }
          return q;
        };
        const [page, all] = await Promise.all([
          filter(supabase.from('units').select(UNIT_FIELDS).order('created_at', { ascending: false }).limit(15)),
          filter(supabase.from('units').select('selling_price').limit(5000)),
        ]);
        if (page.error) return { error: page.error.message };
        const units = (page.data ?? []) as UnitRow[];
        const matches = (all.data ?? []) as { selling_price: number | null }[];
        const prices = matches.map((u) => u.selling_price).filter((p): p is number => !!p && p > 0);
        const total = Math.max(matches.length, units.length);
        return {
          total,
          shown: units.length,
          price_range: prices.length ? { min: formatBDT(Math.min(...prices)), max: formatBDT(Math.max(...prices)) } : null,
          ...(total > units.length
            ? { note: `Only the ${units.length} newest of ${total} matches are listed. Give the total and the price range, not the count or range of the listed units.` }
            : {}),
          units: units.map(candidate),
        };
      },
    }),

    recommend_for_buyer: tool({
      description:
        'Rank the MacBooks that are for sale for a buyer, using TOPSIS (multi-criteria ranking). Use when the owner asks what to offer or recommend to a customer, e.g. "student with 1.2 lakh budget", "developer needs 16GB". Read-only.',
      inputSchema: z.object({
        use_case: z
          .enum(Object.keys(USE_CASES) as [UseCase, ...UseCase[]])
          .describe('everyday = student/office, developer = coding, creative = photo/video, value = cheapest good option'),
        budget: z.number().optional().describe('Maximum price in BDT'),
        family: z.enum(['MacBook Air', 'MacBook Pro']).optional(),
        min_ram_gb: z.number().optional(),
        min_storage_gb: z.number().optional(),
        condition: z
          .enum(['any', 'new', 'used'])
          .optional()
          .describe('new = only brand-new sealed MacBooks; used = only pre-owned; any (default) = both'),
      }),
      execute: async (p) => {
        const { units, error } = await loadSellableStock(supabase);
        if (error) return { error };
        const r = recommendForBuyer(units, {
          useCase: p.use_case,
          budget: p.budget,
          family: p.family,
          minRam: p.min_ram_gb,
          minStorage: p.min_storage_gb,
          condition: p.condition,
        });
        if (!r.ranked.length) return { status: 'none_match', for_sale: units.length, considered: 0 };
        return {
          use_case: USE_CASES[p.use_case].label,
          considered: r.considered,
          // Top 5: the reply names the best one or two; the card on screen lists all five
          top: r.ranked.slice(0, 5).map((x) => ({
            id: x.unit.id,
            rank: x.rank,
            match: `${Math.round(x.score * 100)}%`,
            internal_code: x.unit.internal_code,
            title: buildListingTitle(x.unit),
            condition: conditionLabel(x.unit.condition_grade).label,
            price: formatBDT(x.unit.discount_price ?? x.unit.selling_price),
            strengths: x.strengths,
            weaknesses: x.weaknesses,
          })),
        };
      },
    }),
    inventory_summary: tool({
      description: 'Stock counts and value: how many are for sale, on hold, in intake, sold; also how many of those for sale are new (sealed) and pre-owned',
      inputSchema: z.object({}),
      execute: async () => {
        const { data, error } = await supabase
          .from('units')
          .select('status, selling_price, condition_grade, unit_financials(cost_price)')
          .neq('status', 'archived');
        if (error) return { error: error.message };

        const byStatus: Record<string, { count: number; selling_value: string; raw: number }> = {};
        for (const row of data ?? []) {
          const label = STATUS_LABEL[row.status as string] ?? row.status;
          byStatus[label] ??= { count: 0, selling_value: '', raw: 0 };
          byStatus[label].count += 1;
          byStatus[label].raw += Number(row.selling_price || 0);
        }
        for (const v of Object.values(byStatus)) v.selling_value = formatBDT(v.raw);
        // For sale (published or on hold), split into new and pre-owned
        const forSale = (data ?? []).filter((row) => row.status === 'published' || row.status === 'reserved');
        const newCount = forSale.filter((row) => conditionKind(row.condition_grade as string | null) === 'new').length;
        return { byStatus, for_sale_by_condition: { new: newCount, pre_owned: forSale.length - newCount } };
      },
    }),

    sales_report: tool({
      description:
        'Sales for a date range: count, revenue, profit, split by channel and by model, plus the individual sales (newest first).',
      inputSchema: z.object({
        from_iso: z.string().optional().describe('First day, YYYY-MM-DD (inclusive). Default: 1st of this month'),
        to_iso: z.string().optional().describe('Last day, YYYY-MM-DD (inclusive). Default: today'),
      }),
      execute: async ({ from_iso, to_iso }) => {
        const now = new Date();
        const { start, end, fromDay, toDay } = dhakaRange(from_iso, to_iso, now);

        const { data, error } = await supabase
          .from('sales')
          .select(
            'sold_price, channel, sold_at, payment_method, units(internal_code, serial_number, model_family, display_in, chip, ram_gb, storage_gb, release_label, unit_financials(cost_price))',
          )
          .gte('sold_at', start)
          .lte('sold_at', end)
          .order('sold_at', { ascending: false });
        if (error) return { error: error.message };

        let revenue = 0;
        let cost = 0;
        const byChannel: Record<string, number> = {};
        const byModel: Record<string, { count: number; revenue: number }> = {};
        const list = [];
        for (const s of data ?? []) {
          const price = Number(s.sold_price || 0);
          revenue += price;
          const unit = (Array.isArray(s.units) ? s.units[0] : s.units) as
            | (Partial<UnitRow> & { unit_financials?: unknown })
            | null;
          const finObj = unit?.unit_financials;
          const fin = (Array.isArray(finObj) ? finObj[0] : finObj) as { cost_price?: number } | undefined;
          cost += Number(fin?.cost_price || 0);
          const ch = CHANNEL_LABEL[s.channel as string] ?? s.channel;
          byChannel[ch] = (byChannel[ch] ?? 0) + 1;
          const model = unit ? `${unit.model_family ?? 'MacBook'} ${unit.chip ?? ''}`.trim() : 'Unknown';
          byModel[model] ??= { count: 0, revenue: 0 };
          byModel[model].count += 1;
          byModel[model].revenue += price;
          if (list.length < 15) {
            list.push({
              date: String(s.sold_at).slice(0, 10),
              code: unit?.internal_code,
              serial: unit?.serial_number,
              title: unit ? buildListingTitle(unit) : 'Unknown',
              price: formatBDT(price),
              channel: ch,
            });
          }
        }
        return {
          from: fromDay,
          to: toDay,
          sales_count: data?.length ?? 0,
          revenue: formatBDT(revenue),
          profit: formatBDT(revenue - cost),
          profit_note: cost === 0 && revenue > 0 ? 'Cost prices are missing, so profit equals revenue' : undefined,
          by_channel: byChannel,
          by_model: Object.entries(byModel)
            .sort((a, b) => b[1].count - a[1].count)
            .map(([m, v]) => ({ model: m, count: v.count, revenue: formatBDT(v.revenue) })),
          sales: list,
        };
      },
    }),

    mark_sold: tool({
      description:
        'Prepare a confirmation card to mark ONE MacBook as sold and record the sale. Identify it by serial number or MB-code whenever possible. Nothing changes until the owner taps Confirm.',
      inputSchema: z.object({
        query: z.string().describe('Serial number or MB-code (preferred), or model text'),
        sold_price: z
          .number()
          .positive()
          .optional()
          .describe('Sale price in BDT. Omit to use the listed selling price.'),
        channel: z.enum(['website', 'walk_in', 'facebook']).default('walk_in'),
        payment_method: z.string().default('Cash'),
        customer_name: z.string().optional(),
        customer_phone: z.string().optional(),
      }),
      execute: async (params) => {
        const found = await findUnits(params.query, ['archived']);
        if (found.error) return { error: found.error };
        const matches = found.matches ?? [];
        if (matches.length === 0) {
          return { status: 'not_found', message: `No MacBook matches "${params.query}".` };
        }
        const sellable = matches.filter((u) => u.status !== 'sold');
        if (sellable.length === 0) {
          return {
            status: 'already_sold',
            message: `${matches[0].internal_code} (${matches[0].serial_number ?? 'no serial'}) is already sold.`,
          };
        }
        if (sellable.length > 1) {
          return {
            status: 'ambiguous',
            message: 'Several MacBooks match. Ask which one (by serial or MB-code).',
            candidates: sellable.map(candidate),
          };
        }
        const unit = sellable[0];
        const price = params.sold_price ?? unit.discount_price ?? unit.selling_price;
        if (!price) {
          return {
            status: 'need_price',
            message: `${unit.internal_code} has no selling price. Ask the owner what it sold for.`,
          };
        }
        const payload = { ...params, sold_price: price };
        const { actionId, error } = await queueAction('mark_sold', [unit.id], payload, {
          status: unit.status,
          selling_price: unit.selling_price,
        });
        if (!actionId) return { error: error || 'Could not queue confirmation' };

        return {
          status: 'confirmation_required',
          actionId,
          tool: 'mark_sold',
          unit: {
            id: unit.id,
            internal_code: unit.internal_code,
            serial_number: unit.serial_number,
            title: buildListingTitle(unit),
          },
          warning:
            unit.status === 'draft' || unit.status === 'ready'
              ? 'This MacBook was never published (still in intake).'
              : undefined,
          changeSummary: `Mark sold for ${formatBDT(price)} · ${CHANNEL_LABEL[params.channel]} · ${params.payment_method}`,
        };
      },
    }),

    add_macbook: tool({
      description:
        'Prepare a confirmation card to add a USED MacBook to intake (as a draft). For brand-new sealed ones use add_sealed_macbook instead. Needs at least family, chip, RAM and storage. Nothing is created until the owner taps Confirm; afterwards they add photos and publish from Intake.',
      inputSchema: z.object({
        model_family: z.enum(['MacBook Air', 'MacBook Pro']),
        chip: z.string().describe('e.g. M1, M2, M3 Pro, M4 Max'),
        display_in: z.number().optional().describe('Screen size in inches, e.g. 13, 14, 15, 16'),
        ram_gb: z.number().int().positive(),
        storage_gb: z.number().int().positive().describe('256, 512, 1024 (=1 TB), 2048'),
        serial_number: z.string().optional(),
        colour: z.string().optional(),
        condition_grade: z.enum(['mint', 'grade_a', 'grade_b', 'grade_c']).optional(),
        cycle_count: z.number().int().nonnegative().optional(),
        selling_price: z.number().positive().optional(),
        cost_price: z.number().positive().optional(),
        notes: z.string().optional(),
      }),
      execute: async (p) => {
        // Used MacBooks are only saved once a photo is taken (owner's rule), so chat can't create them.
        if (USED_NEEDS_PHOTO) {
          return {
            status: 'use_camera',
            message:
              'Used MacBooks are added by taking photos: open Intake → Used MacBook and photograph the About This Mac screen. Nothing is saved before that.',
            link: '/intake/new',
          };
        }
        const chip = normalizeChipName(p.chip);
        const model = matchCatalogueModel(p.model_family, p.display_in ?? null, chip, null);
        const valid =
          model &&
          model.family === p.model_family &&
          chip &&
          model.chips.some((c) => c.toLowerCase() === chip.toLowerCase()) &&
          (!p.display_in || Math.abs(model.display_in - p.display_in) < 1);
        if (!model || !valid) {
          const options = MAC_MODELS.filter((m) => m.family === p.model_family).map(
            (m) => `${m.size_in}" ${m.chips.join('/')} (${m.release_label})`,
          );
          return {
            status: 'invalid',
            message: `No ${p.model_family} with chip ${p.chip}${p.display_in ? ` and a ${p.display_in}" screen` : ''} exists in the catalogue.`,
            valid_options: options,
          };
        }
        const problems: string[] = [];
        if (!model.ram_options.includes(p.ram_gb)) {
          problems.push(`RAM ${p.ram_gb} GB isn't offered (valid: ${model.ram_options.join(', ')} GB)`);
        }
        if (!model.storage_options.includes(p.storage_gb)) {
          problems.push(
            `Storage ${p.storage_gb} GB isn't offered (valid: ${model.storage_options.join(', ')} GB)`,
          );
        }
        const serial = p.serial_number?.replace(/\s+/g, '').toUpperCase() || null;
        if (serial && !/^[A-Z0-9]{8,14}$/.test(serial)) {
          problems.push(`Serial "${p.serial_number}" doesn't look like an Apple serial (8–14 letters/digits)`);
        }
        if (serial) {
          const { data: dup } = await supabase
            .from('units')
            .select('internal_code, status')
            .ilike('serial_number', serial)
            .maybeSingle();
          if (dup) {
            problems.push(
              `Serial ${serial} is already in the system as ${dup.internal_code} (${STATUS_LABEL[dup.status] ?? dup.status})`,
            );
          }
        }
        if (problems.length > 0) return { status: 'invalid', message: problems.join('. ') };

        const specs = {
          model_id: model.id,
          model_family: model.family,
          display_in: model.display_in,
          release_label: model.release_label,
          chip: model.chips.find((c) => c.toLowerCase() === chip!.toLowerCase()) ?? chip,
          cpu_cores: model.cpu_core_options.length === 1 ? model.cpu_core_options[0] : null,
          gpu_cores: model.gpu_core_options.length === 1 ? model.gpu_core_options[0] : null,
          ram_gb: p.ram_gb,
          storage_gb: p.storage_gb,
          serial_number: serial,
          colour: p.colour ?? null,
          condition_grade: p.condition_grade ?? null,
          cycle_count: p.cycle_count ?? null,
          selling_price: p.selling_price ?? null,
          notes: p.notes ?? null,
        };
        const { actionId, error } = await queueAction(
          'add_macbook',
          [],
          { specs, cost_price: p.cost_price ?? null },
          {},
        );
        if (!actionId) return { error: error || 'Could not queue confirmation' };

        const extras = [
          serial ? `Serial ${serial}` : 'No serial yet',
          p.selling_price ? `Price ${formatBDT(p.selling_price)}` : 'No price yet',
          p.cost_price ? `Cost ${formatBDT(p.cost_price)}` : null,
        ].filter(Boolean);
        return {
          status: 'confirmation_required',
          actionId,
          tool: 'add_macbook',
          unit: { id: null, internal_code: 'New', serial_number: serial, title: buildListingTitle(specs) },
          changeSummary: `Add to Intake as a draft · ${extras.join(' · ')}`,
        };
      },
    }),

    add_sealed_macbook: tool({
      description:
        'Prepare a confirmation card to list BRAND-NEW SEALED MacBooks (M3 or newer) straight to For sale, using Apple\'s product photo; no inspection or photos needed. Use this when the owner says new / sealed / boxed / intact. Needs model, chip, memory, storage, colour and selling price. Several identical units can be added at once (quantity or a list of serials).',
      inputSchema: z.object({
        model_family: z.enum(['MacBook Air', 'MacBook Pro']),
        chip: z.string().describe('Chip name only, e.g. M3, M4, M4 Pro, M5 Max, M6. Put core counts in cpu_cores / gpu_cores, not here.'),
        display_in: z.number().optional().describe('13, 14, 15 or 16'),
        cpu_cores: z.number().int().optional().describe('CPU cores, e.g. 12 when the owner says "twelve core"'),
        gpu_cores: z.number().int().optional(),
        proled_xdr: z.boolean().optional().describe('true only if the owner says PROLED / OLED / XDR model'),
        ram_gb: z.number().int().positive(),
        storage_gb: z.number().int().positive().describe('256, 512, 1024 (=1 TB), 2048, 4096, 8192, 16384'),
        colour: z.string().optional(),
        selling_price: z.number().positive().optional(),
        cost_price: z.number().positive().optional(),
        quantity: z.number().int().min(1).max(20).optional(),
        serials: z.array(z.string()).optional(),
      }),
      execute: async (input0) => {
        // Spoken answers often end up inside the chip name ("M4 Pro 12-core", "M4 Pro 12 core 16 GPU"):
        // move the core counts to their own fields so the catalogue lookup still matches.
        const p = { ...input0 };
        const cpuInChip = p.chip.match(/(\d{1,2})\s*-?\s*core(?:\s*cpu)?(?!\s*gpu)/i);
        const gpuInChip = p.chip.match(/(\d{1,2})\s*-?\s*(?:core\s*)?gpu/i);
        if (cpuInChip && !p.cpu_cores) p.cpu_cores = Number(cpuInChip[1]);
        if (gpuInChip && !p.gpu_cores) p.gpu_cores = Number(gpuInChip[1]);
        p.chip = p.chip.replace(/[,/]?\s*\d{1,2}\s*-?\s*(core|gpu|cpu)(\s*(cpu|gpu))?/gi, '').trim();
        const chip = (normalizeChipName(p.chip) ?? p.chip).toLowerCase();
        const size = p.display_in ? Math.floor(p.display_in) : null;
        const products = NEW_MACBOOKS.filter(
          (m) =>
            m.family === p.model_family &&
            (!size || Math.floor(m.display_in) === size) &&
            m.variants.some((v) => v.chip.toLowerCase() === chip) &&
            (p.proled_xdr ? m.id.endsWith('-xdr') : !m.id.endsWith('-xdr')),
        );
        if (!products.length) {
          return {
            status: 'invalid',
            message: `No new ${p.model_family}${size ? ` ${size}"` : ''} with ${p.chip} in the list (M3 and newer).`,
            valid_options: NEW_MACBOOKS.filter((m) => m.family === p.model_family).map((m) => m.name),
          };
        }
        if (products.length > 1) {
          return { status: 'ask_owner', message: 'Which screen size?', options: products.map((m) => m.name) };
        }
        const product = products[0];
        const variants = product.variants.filter(
          (v) =>
            v.chip.toLowerCase() === chip &&
            (!p.cpu_cores || v.cpu === p.cpu_cores) &&
            (!p.gpu_cores || v.gpu === p.gpu_cores),
        );
        if (!variants.length) {
          return {
            status: 'invalid',
            message: `${product.name} with ${p.chip} comes as: ${product.variants.map((v) => `${v.chip} ${v.cpu}-core CPU/${v.gpu}-core GPU`).join('; ')}`,
          };
        }
        // Prefer the one whose memory/storage fits when several chip variants remain
        const fitting = variants.filter((v) => v.ram.includes(p.ram_gb) && v.storage.includes(p.storage_gb));
        if (fitting.length > 1) {
          return {
            status: 'ask_owner',
            message: `Which ${variants[0].chip}? Ask the owner, then call again with cpu_cores set (chip stays "${variants[0].chip}").`,
            options: fitting.map((v) => ({ label: `${v.cpu}-core CPU / ${v.gpu}-core GPU`, cpu_cores: v.cpu, gpu_cores: v.gpu })),
          };
        }
        const variant = fitting[0] ?? variants[0];
        if (!p.colour) return { status: 'ask_owner', message: 'Which colour?', options: product.colours };
        const colour = product.colours.find((c) => c.toLowerCase().replace(/\s/g, '') === p.colour!.toLowerCase().replace(/\s/g, ''));
        if (!colour) return { status: 'invalid', message: `${product.name} comes in ${product.colours.join(', ')}` };
        if (!p.selling_price) return { status: 'ask_owner', message: 'What is the selling price?' };

        const serials = p.serials?.length
          ? p.serials
          : Array.from({ length: p.quantity ?? 1 }, () => null as string | null);
        const input = {
          productId: product.id,
          variantId: variant.id,
          ram_gb: p.ram_gb,
          storage_gb: p.storage_gb,
          colour,
          selling_price: p.selling_price,
          cost_price: p.cost_price ?? null,
          serials,
          source: 'assistant' as const,
        };
        const checked = await validateSealed(supabase, input);
        if ('error' in checked) return { status: 'invalid', message: checked.error };

        const { actionId, error } = await queueAction('add_sealed_macbook', [], input, {});
        if (!actionId) return { error: error || 'Could not queue confirmation' };
        const qty = serials.length;
        const title = `${product.family} ${Math.floor(product.display_in)}" ${variant.chip}${product.id.endsWith('-xdr') ? ' PROLED XDR' : ''} · ${variant.cpu}-core CPU/${variant.gpu}-core GPU · ${p.ram_gb} GB · ${formatStorageLabel(p.storage_gb)} · ${colour}`;
        return {
          status: 'confirmation_required',
          actionId,
          tool: 'add_sealed_macbook',
          unit: {
            id: null,
            internal_code: qty > 1 ? `${qty} new` : 'New',
            serial_number: checked.serials.filter(Boolean).join(', ') || null,
            title: `${title} (sealed)`,
          },
          changeSummary: [
            `List ${qty > 1 ? `${qty} ` : ''}for sale at ${formatBDT(p.selling_price)}${qty > 1 ? ' each' : ''}`,
            p.cost_price ? `cost ${formatBDT(p.cost_price)}` : null,
            "Apple's photo added",
          ]
            .filter(Boolean)
            .join(' · '),
        };
      },
    }),

    update_unit: tool({
      description:
        'Prepare a confirmation card to change price, discount, condition grade, notes, or put a MacBook on hold / back for sale.',
      inputSchema: z.object({
        query: z.string().describe('Serial number or MB-code (preferred), or model text'),
        selling_price: z.number().positive().optional(),
        discount_price: z.number().positive().nullable().optional(),
        condition_grade: z.enum(['mint', 'grade_a', 'grade_b', 'grade_c']).optional(),
        notes: z.string().optional(),
        status: z.enum(['published', 'reserved']).optional().describe('published = for sale, reserved = on hold'),
      }),
      execute: async (params) => {
        const found = await findUnits(params.query, ['archived', 'sold']);
        if (found.error) return { error: found.error };
        const matches = found.matches ?? [];
        if (matches.length === 0) {
          return { status: 'not_found', message: `No unsold MacBook matches "${params.query}".` };
        }
        if (matches.length > 1) {
          return {
            status: 'ambiguous',
            message: 'Several MacBooks match. Ask which one (by serial or MB-code).',
            candidates: matches.map(candidate),
          };
        }
        const unit = matches[0];
        if (updates_publishes_draft(params.status, unit.status)) {
          return {
            status: 'invalid',
            message: `${unit.internal_code} is still in intake. Publish it from Intake, which checks the serial, the 3 locks and the price first.`,
          };
        }
        const { query: _q, ...updates } = params;
        const { actionId, error } = await queueAction('update_unit', [unit.id], updates, {
          selling_price: unit.selling_price,
          discount_price: unit.discount_price,
          condition_grade: unit.condition_grade,
          notes: unit.notes,
          status: unit.status,
        });
        if (!actionId) return { error: error || 'Could not queue confirmation' };

        const parts: string[] = [];
        if (updates.selling_price) parts.push(`Price → ${formatBDT(updates.selling_price)}`);
        if (updates.discount_price !== undefined) parts.push(`Discount → ${formatBDT(updates.discount_price)}`);
        if (updates.condition_grade) parts.push(`Grade → ${updates.condition_grade}`);
        if (updates.status) parts.push(`Status → ${STATUS_LABEL[updates.status]}`);
        if (updates.notes !== undefined) parts.push('Update notes');

        return {
          status: 'confirmation_required',
          actionId,
          tool: 'update_unit',
          unit: {
            id: unit.id,
            internal_code: unit.internal_code,
            serial_number: unit.serial_number,
            title: buildListingTitle(unit),
          },
          changeSummary: parts.join(', ') || 'Update unit fields',
        };
      },
    }),

    archive_unit: tool({
      description: 'Prepare a confirmation card to archive (hide) a MacBook, e.g. faulty or written off.',
      inputSchema: z.object({
        query: z.string().describe('Serial number or MB-code (preferred), or model text'),
        reason: z.string().optional(),
      }),
      execute: async ({ query, reason }) => {
        const found = await findUnits(query, ['archived']);
        if (found.error) return { error: found.error };
        const matches = found.matches ?? [];
        if (matches.length === 0) return { status: 'not_found', message: `No MacBook matches "${query}".` };
        if (matches.length > 1) {
          return {
            status: 'ambiguous',
            message: 'Several MacBooks match. Ask which one (by serial or MB-code).',
            candidates: matches.map(candidate),
          };
        }
        const unit = matches[0];
        const { actionId, error } = await queueAction(
          'archive_unit',
          [unit.id],
          { reason: reason || 'Archived via assistant' },
          { status: unit.status },
        );
        if (!actionId) return { error: error || 'Could not queue confirmation' };
        return {
          status: 'confirmation_required',
          actionId,
          tool: 'archive_unit',
          unit: {
            id: unit.id,
            internal_code: unit.internal_code,
            serial_number: unit.serial_number,
            title: buildListingTitle(unit),
          },
          changeSummary: `Archive (${reason || 'no reason given'})`,
        };
      },
    }),
  };
}

/** Drafts must go through Intake's publish checks; the assistant can't skip them */
function updates_publishes_draft(next: string | undefined, current: string) {
  return Boolean(next) && (current === 'draft' || current === 'ready');
}

/**
 * Whole Dhaka days: "2026-12-01".."2026-12-10" means 00:00 on the 1st to 23:59
 * on the 10th (+06:00). A bare date as the end would otherwise cut off that day.
 */
export function dhakaRange(from?: string, to?: string, now = new Date()) {
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Dhaka' }).format(now);
  const day = (v: string | undefined) => (v && /^\d{4}-\d{2}-\d{2}/.test(v) ? v.slice(0, 10) : undefined);
  const fromDay = day(from) ?? `${today.slice(0, 8)}01`;
  const toDay = day(to) ?? today;
  return {
    fromDay,
    toDay,
    start: new Date(`${fromDay}T00:00:00+06:00`).toISOString(),
    end: new Date(`${toDay}T23:59:59.999+06:00`).toISOString(),
  };
}
