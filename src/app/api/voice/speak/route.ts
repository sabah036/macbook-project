import { NextResponse } from 'next/server';
import { z } from 'zod';

/**
 * Text-to-speech for the voice conversation (English), via OpenAI. The audio is streamed
 * straight through so playback can start before the whole sentence is synthesised.
 * GET tells the page whether OpenAI speech is available; otherwise it uses the browser's voice.
 */
export const maxDuration = 30;

const Body = z.object({ text: z.string().trim().min(1).max(600) });

export async function GET() {
  return NextResponse.json({ openai: Boolean(process.env.OPENAI_API_KEY) });
}

export async function POST(req: Request) {
  const key = process.env.OPENAI_API_KEY;
  if (!key) return NextResponse.json({ error: 'not_configured' }, { status: 501 });

  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: 'bad_request' }, { status: 400 });

  const res = await fetch('https://api.openai.com/v1/audio/speech', {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: process.env.AI_VOICE_TTS_MODEL || 'gpt-4o-mini-tts',
      voice: process.env.AI_VOICE_TTS_VOICE || 'alloy',
      input: parsed.data.text,
      instructions: 'Friendly, clear shop assistant. Natural, brisk pace. Read numbers and codes clearly.',
      response_format: 'mp3',
    }),
    signal: AbortSignal.timeout(20_000),
  }).catch(() => null);

  if (!res?.ok || !res.body) {
    const detail = res ? await res.text() : 'network error';
    console.error('OpenAI TTS error', res?.status, detail.slice(0, 300));
    return NextResponse.json({ error: res?.status === 401 ? 'bad_key' : 'service_error' }, { status: 502 });
  }
  return new Response(res.body, { headers: { 'Content-Type': 'audio/mpeg', 'Cache-Control': 'no-store' } });
}
