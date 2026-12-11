import { anthropic } from '@ai-sdk/anthropic';
import { google } from '@ai-sdk/google';
import { openai } from '@ai-sdk/openai';
import type { LanguageModelV4 } from '@ai-sdk/provider';
import { APICallError, wrapLanguageModel, type LanguageModel } from 'ai';
import { getSupabaseServerClient, isSupabaseConfigured } from '@/lib/supabase/server';

export type AIProviderName = 'google' | 'openai' | 'anthropic';

export function getActiveProviderName(): AIProviderName {
  const raw = (process.env.AI_PROVIDER || 'google').toLowerCase();
  if (raw === 'openai' || raw === 'anthropic') return raw;
  return 'google';
}

export function getVisionModel(): { model: LanguageModel; modelName: string } {
  const provider = getActiveProviderName();
  const configured = process.env.AI_VISION_MODEL;

  if (provider === 'openai') {
    const modelName = configured || 'gpt-4o-mini';
    return { model: openai(modelName), modelName: `openai:${modelName}` };
  }
  if (provider === 'anthropic') {
    const modelName = configured || 'claude-3-5-haiku-latest';
    return { model: anthropic(modelName), modelName: `anthropic:${modelName}` };
  }

  const modelName = configured || 'gemini-3.5-flash';
  return { model: google(modelName), modelName: `google:${modelName}` };
}

/**
 * Vision models to try in order: the configured one, then fallbacks for when it is
 * overloaded or retired. Override with AI_VISION_FALLBACK_MODELS (comma-separated).
 */
export function getVisionModelCandidates(): { model: LanguageModel; modelName: string }[] {
  const primary = getVisionModel();
  const provider = getActiveProviderName();
  const defaults: Record<AIProviderName, string[]> = {
    google: ['gemini-3.5-flash-lite', 'gemini-flash-latest'],
    openai: [],
    anthropic: [],
  };
  const fallbackNames = process.env.AI_VISION_FALLBACK_MODELS
    ? process.env.AI_VISION_FALLBACK_MODELS.split(',').map((m) => m.trim()).filter(Boolean)
    : defaults[provider];

  const make = (name: string) =>
    provider === 'openai' ? openai(name) : provider === 'anthropic' ? anthropic(name) : google(name);

  const seen = new Set([primary.modelName]);
  const list = [primary];
  for (const name of fallbackNames) {
    const modelName = `${provider}:${name}`;
    if (seen.has(modelName)) continue;
    seen.add(modelName);
    list.push({ model: make(name), modelName });
  }
  return list;
}

/** Errors where another model may still work: quota, overload, retired model, server error */
function shouldFallback(err: unknown) {
  if (APICallError.isInstance(err) && err.statusCode && [404, 429, 500, 503].includes(err.statusCode)) {
    return true;
  }
  const msg = err instanceof Error ? err.message : String(err);
  return /quota|rate limit|high demand|overloaded|unavailable|not found/i.test(msg);
}

/**
 * One model that tries each candidate in order. Once a candidate answers it is
 * kept for the rest of the request, so every tool step talks to the same model
 * (Gemini 3 thought signatures are per model). Create one per request.
 */
function withFallback(candidates: LanguageModelV4[]): LanguageModel {
  let active = 0;
  async function attempt<T>(run: (m: LanguageModelV4) => PromiseLike<T>): Promise<T> {
    let lastErr: unknown;
    for (let i = active; i < candidates.length; i++) {
      try {
        const result = await run(candidates[i]);
        active = i;
        return result;
      } catch (err) {
        lastErr = err;
        if (!shouldFallback(err) || i === candidates.length - 1) throw err;
        console.warn(`[ai] ${candidates[i].modelId} failed (${err instanceof Error ? err.message.slice(0, 80) : err}); trying ${candidates[i + 1].modelId}`);
      }
    }
    throw lastErr;
  }
  return wrapLanguageModel({
    model: candidates[0],
    middleware: {
      specificationVersion: 'v4',
      wrapGenerate: ({ params }) => attempt((m) => m.doGenerate(params)),
      wrapStream: ({ params }) => attempt((m) => m.doStream(params)),
    },
  });
}

export function getAssistantModel(): { model: LanguageModel; modelName: string } {
  const provider = getActiveProviderName();
  const configured = process.env.AI_ASSISTANT_MODEL;

  if (provider === 'openai') {
    const modelName = configured || 'gpt-4o-mini';
    return { model: openai(modelName), modelName: `openai:${modelName}` };
  }
  if (provider === 'anthropic') {
    const modelName = configured || 'claude-3-5-haiku-latest';
    return { model: anthropic(modelName), modelName: `anthropic:${modelName}` };
  }

  // Free-tier Gemini keys have small per-model daily limits, so fall back across models
  const primary = configured || 'gemini-3.5-flash';
  const fallbacks = (process.env.AI_ASSISTANT_FALLBACK_MODELS ?? 'gemini-3.5-flash-lite,gemini-flash-latest')
    .split(',')
    .map((m) => m.trim())
    .filter((m) => m && m !== primary);
  const names = [primary, ...fallbacks];
  return {
    model: withFallback(names.map((n) => google(n) as unknown as LanguageModelV4)),
    modelName: `google:${names.join('>')}`,
  };
}

/**
 * Checks monthly AI spend against AI_MONTHLY_SPEND_CAP_USD (NFR-7).
 */
export async function checkMonthlySpendCap(): Promise<{
  allowed: boolean;
  spentUsd: number;
  capUsd: number;
}> {
  const capUsd = Number(process.env.AI_MONTHLY_SPEND_CAP_USD || '25');
  if (!isSupabaseConfigured()) {
    return { allowed: true, spentUsd: 0, capUsd };
  }

  const supabase = getSupabaseServerClient();
  const startOfMonth = new Date();
  startOfMonth.setUTCDate(1);
  startOfMonth.setUTCHours(0, 0, 0, 0);

  const { data } = await supabase
    .from('extraction_runs')
    .select('estimated_cost_usd')
    .gte('created_at', startOfMonth.toISOString());

  const spentUsd = (data ?? []).reduce(
    (sum, row) => sum + Number(row.estimated_cost_usd || 0),
    0,
  );

  return {
    allowed: spentUsd < capUsd,
    spentUsd: Math.round(spentUsd * 10000) / 10000,
    capUsd,
  };
}
