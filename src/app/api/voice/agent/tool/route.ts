import { NextResponse } from 'next/server';
import { z } from 'zod';
import { createAssistantTools } from '@/lib/ai/assistant-tools';

/*
 * Runs one assistant tool for the Deepgram Voice Agent mode. The agent asks the browser to call a
 * function; the browser posts it here; the result goes back to the agent as text. These are the
 * exact tools typed chat uses: write tools return "confirmation_required" and the change happens
 * only when the owner taps Confirm on the card.
 */
export const maxDuration = 30;

const Body = z.object({ id: z.string().min(1), name: z.string().min(1), arguments: z.string().max(20_000) });

export async function POST(req: Request) {
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: 'bad_request' }, { status: 400 });
  const { id, name } = parsed.data;

  const tools = createAssistantTools() as unknown as Record<string, { inputSchema: unknown; execute?: (input: unknown, options: unknown) => PromiseLike<unknown> }>;
  const t = Object.hasOwn(tools, name) ? tools[name] : undefined;
  if (!t?.execute) return NextResponse.json({ error: 'unknown_tool' }, { status: 400 });

  let raw: unknown;
  try {
    raw = parsed.data.arguments.trim() ? JSON.parse(parsed.data.arguments) : {};
  } catch {
    return NextResponse.json({ error: 'bad_arguments' }, { status: 400 });
  }
  const input = (t.inputSchema as z.ZodTypeAny).safeParse(raw);
  if (!input.success) {
    return NextResponse.json({ input: raw, output: { status: 'invalid', issues: input.error.issues.map((i) => i.message) } });
  }

  try {
    const output = await t.execute(input.data, { toolCallId: id, messages: [] });
    return NextResponse.json({ input: input.data, output });
  } catch (e) {
    console.error('agent tool error', name, e);
    return NextResponse.json({ input: input.data, error: 'tool_failed' }, { status: 500 });
  }
}
