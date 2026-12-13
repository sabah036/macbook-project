import { NextResponse } from 'next/server';
import { asSchema } from 'ai';
import { buildAssistantInstructions } from '@/lib/ai/assistant-prompt';
import { createAssistantTools } from '@/lib/ai/assistant-tools';
import { grantDeepgramToken } from '@/lib/voice/deepgram-token';
import { agentGreeting } from '@/lib/voice/agent-greeting';

/*
 * Deepgram Voice Agent mode (prototype). Returns a 30-second token and the agent's Settings:
 * Deepgram listens (Flux), thinks with a Deepgram-managed OpenAI model, and speaks (Aura-2),
 * all on one WebSocket. The tools are the same ones typed chat uses, declared as client-side
 * functions: the browser runs each call through /api/voice/agent/tool, so write tools still only
 * return a Confirm card and never change data on their own.
 * Billing: Deepgram charges per minute of connection (Voice Agent "Standard" tier); the managed
 * LLM is included, so this mode does not use the OPENAI_API_KEY.
 */
export const dynamic = 'force-dynamic';

const KEYTERMS = ['MacBook', 'MacBook Air', 'MacBook Pro', 'M1', 'M2', 'M3', 'M4', 'M5', 'lakh', 'serial', 'discount', 'sealed', 'pre-owned',
  'M4 Pro', 'M4 Max', 'M5 Pro', 'M5 Max', 'Space Black', 'Space Gray', 'Silver', 'Sky Blue', 'Midnight', 'Starlight'];

/**
 * Handled by the browser itself (not /api/voice/agent/tool): ends the call after the goodbye is
 * spoken, so the per-minute billing stops. defer_until_eot waits until the owner has finished talking.
 */
const END_CONVERSATION = {
  name: 'end_conversation',
  description: 'End the voice call. Call it right after saying goodbye, when the owner says bye or that they are done.',
  parameters: { type: 'object', properties: {}, required: [] },
  defer_until_eot: true,
};

export async function GET() {
  const tokenResult = await grantDeepgramToken();
  if ('error' in tokenResult) return NextResponse.json({ error: tokenResult.error }, { status: tokenResult.status });

  const tools = createAssistantTools();
  const functions = Object.entries(tools).map(([name, t]) => {
    const parameters = { ...(asSchema(t.inputSchema).jsonSchema as Record<string, unknown>) };
    delete parameters.$schema;
    return { name, description: t.description ?? name, parameters };
  });

  const settings = {
    type: 'Settings',
    audio: {
      input: { encoding: 'linear16', sample_rate: 16000 }, // what public/voice/pcm-worklet.js produces
      output: { encoding: 'linear16', sample_rate: 24000, container: 'none' },
    },
    agent: {
      // Flux: Deepgram's conversational model, which detects the end of a turn itself and holds the
      // agent's reply until the turn is confirmed. eot_threshold 0.8 = fewer false "done talking";
      // eot_timeout_ms = end the turn after this much silence even if unsure.
      listen: {
        provider: {
          type: 'deepgram',
          version: 'v2',
          model: 'flux-general-en',
          keyterms: KEYTERMS,
          eot_threshold: 0.8,
          eot_timeout_ms: 4000,
        },
      },
      think: {
        provider: { type: 'open_ai', model: process.env.AI_AGENT_THINK_MODEL || 'gpt-4.1-mini', temperature: 0.2 },
        prompt: buildAssistantInstructions({ voice: true, agent: true }),
        functions: [...functions, END_CONVERSATION],
      },
      speak: { provider: { type: 'deepgram', model: process.env.AI_AGENT_VOICE || 'aura-2-arcas-en', speed: 1.0 } },
      greeting: agentGreeting(),
    },
  };

  return NextResponse.json({ token: tokenResult.token, settings }, { headers: { 'Cache-Control': 'no-store' } });
}
