import { toAppStorageUrl } from '@/lib/media/storage-url';
import { NextResponse } from 'next/server';
import { getSupabaseServerClient } from '@/lib/supabase/server';

export async function POST(
  req: Request,
  context: { params: Promise<{ unitId: string }> },
) {
  const { unitId } = await context.params;
  const form = await req.formData();
  const file = form.get('file') as File | null;
  const kind = String(form.get('kind') || 'product') as
    | 'product'
    | 'about_screen'
    | 'power_screen'
    | 'battery_public';
  const sortOrder = Number(form.get('sortOrder') || 0);
  const isCover = String(form.get('isCover') || 'false') === 'true';
  const originalBytes = Number(form.get('originalBytes') || file?.size || 0);

  if (!file) {
    return NextResponse.json({ error: 'Missing file' }, { status: 400 });
  }

  const supabase = getSupabaseServerClient();
  const isSpecOriginal = kind === 'about_screen' || kind === 'power_screen';
  const bucket = isSpecOriginal ? 'spec-originals' : 'product-photos';
  const ext = file.name.split('.').pop() || 'jpg';
  const path = `${unitId}/${kind}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}.${ext}`;

  const buffer = Buffer.from(await file.arrayBuffer());
  const { error: uploadErr } = await supabase.storage
    .from(bucket)
    .upload(path, buffer, {
      contentType: file.type || 'image/jpeg',
      upsert: false,
    });

  if (uploadErr) {
    return NextResponse.json({ error: uploadErr.message }, { status: 500 });
  }

  if (isCover) {
    await supabase
      .from('unit_photos')
      .update({ is_cover: false })
      .eq('unit_id', unitId);
  }

  const displayPath = isSpecOriginal
    ? null
    : supabase.storage.from(bucket).getPublicUrl(path).data.publicUrl;

  const { data: photoRow, error: dbErr } = await supabase
    .from('unit_photos')
    .insert({
      unit_id: unitId,
      original_path: path,
      display_path: displayPath,
      kind,
      sort_order: sortOrder,
      is_cover: isCover,
      original_bytes: originalBytes,
    })
    .select('*')
    .single();

  if (dbErr) {
    return NextResponse.json({ error: dbErr.message }, { status: 500 });
  }

  return NextResponse.json(
    { photo: { ...photoRow, display_path: toAppStorageUrl(photoRow.display_path) } },
    { status: 201 },
  );
}

export async function PATCH(
  req: Request,
  context: { params: Promise<{ unitId: string }> },
) {
  const { unitId } = await context.params;
  const body = await req.json();
  const supabase = getSupabaseServerClient();

  if (body.coverPhotoId) {
    await supabase
      .from('unit_photos')
      .update({ is_cover: false })
      .eq('unit_id', unitId);
    await supabase
      .from('unit_photos')
      .update({ is_cover: true })
      .eq('id', body.coverPhotoId)
      .eq('unit_id', unitId);
  }

  if (Array.isArray(body.orderedIds)) {
    for (let i = 0; i < body.orderedIds.length; i++) {
      await supabase
        .from('unit_photos')
        .update({ sort_order: i })
        .eq('id', body.orderedIds[i])
        .eq('unit_id', unitId);
    }
  }

  return NextResponse.json({ ok: true });
}
