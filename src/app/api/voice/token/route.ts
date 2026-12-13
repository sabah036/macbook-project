import { NextResponse } from 'next/server';
import { grantDeepgramToken } from '@/lib/voice/deepgram-token';

/** 30-second Deepgram token for the classic voice mode's live speech stream. */
export const dynamic = 'force-dynamic';

export async function GET() {
  const r = await grantDeepgramToken();
  if ('error' in r) return NextResponse.json({ error: r.error }, { status: r.status });
  return NextResponse.json(r, { headers: { 'Cache-Control': 'no-store' } });
}
