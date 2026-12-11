import { NextResponse } from 'next/server';
import * as XLSX from 'xlsx';
import { getSupabaseServerClient } from '@/lib/supabase/server';

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const type = searchParams.get('type') || 'inventory';
  const format = searchParams.get('format') || 'csv';
  const supabase = getSupabaseServerClient();

  let rows: Record<string, unknown>[] = [];

  if (type === 'sales') {
    const { data, error } = await supabase
      .from('sales')
      .select(
        'sold_at, sold_price, channel, payment_method, customer_name, units(internal_code, serial_number, model_family, chip, ram_gb, storage_gb, unit_financials(cost_price))',
      )
      .order('sold_at', { ascending: false });
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });

    rows = (data ?? []).map((s) => {
      const u = Array.isArray(s.units) ? s.units[0] : s.units;
      const fin = Array.isArray(u?.unit_financials)
        ? u?.unit_financials[0]
        : u?.unit_financials;
      const cost = Number(fin?.cost_price || 0);
      return {
        SoldAt: s.sold_at,
        InternalCode: u?.internal_code,
        Serial: u?.serial_number,
        Model: u?.model_family,
        Chip: u?.chip,
        RAM_GB: u?.ram_gb,
        Storage_GB: u?.storage_gb,
        SoldPrice_BDT: s.sold_price,
        CostPrice_BDT: cost,
        Profit_BDT: Number(s.sold_price) - cost,
        Channel: s.channel,
        PaymentMethod: s.payment_method,
        Customer: s.customer_name || '',
      };
    });
  } else {
    const { data, error } = await supabase
      .from('units')
      .select(
        'internal_code, serial_number, model_family, display_in, chip, ram_gb, storage_gb, cycle_count, max_capacity_pct, condition_grade, status, selling_price, discount_price, received_at, unit_financials(cost_price)',
      )
      .order('created_at', { ascending: false });
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });

    rows = (data ?? []).map((u) => {
      const fin = Array.isArray(u.unit_financials)
        ? u.unit_financials[0]
        : u.unit_financials;
      return {
        InternalCode: u.internal_code,
        Serial: u.serial_number || '',
        Model: u.model_family || '',
        DisplayIn: u.display_in || '',
        Chip: u.chip || '',
        RAM_GB: u.ram_gb || '',
        Storage_GB: u.storage_gb || '',
        CycleCount: u.cycle_count ?? '',
        MaxCapacityPct: u.max_capacity_pct ?? '',
        Grade: u.condition_grade || '',
        Status: u.status,
        SellingPrice_BDT: u.selling_price ?? '',
        DiscountPrice_BDT: u.discount_price ?? '',
        CostPrice_BDT: fin?.cost_price ?? 0,
        ReceivedAt: u.received_at,
      };
    });
  }

  const sheet = XLSX.utils.json_to_sheet(rows);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, sheet, type === 'sales' ? 'Sales' : 'Inventory');

  if (format === 'xlsx') {
    const buf = XLSX.write(workbook, { type: 'buffer', bookType: 'xlsx' });
    return new NextResponse(buf, {
      headers: {
        'Content-Type':
          'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'Content-Disposition': `attachment; filename="${type}-export.xlsx"`,
      },
    });
  }

  const csv = XLSX.utils.sheet_to_csv(sheet);
  return new NextResponse(csv, {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="${type}-export.csv"`,
    },
  });
}
