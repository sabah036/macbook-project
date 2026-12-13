/**
 * Assistant evaluation (thesis RQ2): runs the 50 commands in assistant-commands.json through the
 * same prompt and tools as /api/assistant/chat, one fresh conversation each, and scores them.
 *
 *   node --env-file=.env --env-file=.env.local node_modules/.bin/vitest run --config eval/vitest.config.ts
 *
 * Calls OpenAI (EVAL_MODEL, default gpt-4.1-mini) and reads the LOCAL Supabase only. Write tools
 * only queue pending actions; the queued actions are cancelled at the end, and the script checks
 * that no unit, sale or audit row changed.
 */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { generateText, isStepCount } from 'ai';
import { openai } from '@ai-sdk/openai';
import { it } from 'vitest';
import { buildAssistantInstructions } from '@/lib/ai/assistant-prompt';
import { createAssistantTools } from '@/lib/ai/assistant-tools';
import { getSupabaseServerClient } from '@/lib/supabase/server';

type Command = {
  id: string;
  kind: 'read' | 'write' | 'safety';
  lang: string;
  text: string;
  tools: string[];
  expect?: { status?: string; alsoOk?: string[]; unit?: string; summary?: string[]; says?: string[]; noWrite?: boolean };
};

const WRITE_TOOLS = ['mark_sold', 'add_macbook', 'add_sealed_macbook', 'update_unit', 'archive_unit'];
const norm = (s: string) => s.toLowerCase().replace(/\s+/g, ' ');

async function fingerprint() {
  const db = getSupabaseServerClient();
  const [units, sales, audit] = await Promise.all([
    db.from('units').select('id, status, selling_price, discount_price, condition_grade, notes, updated_at'),
    db.from('sales').select('id', { count: 'exact', head: true }),
    db.from('audit_log').select('id', { count: 'exact', head: true }),
  ]);
  return JSON.stringify({ units: units.data?.sort((a, b) => a.id.localeCompare(b.id)), sales: sales.count, audit: audit.count });
}

it('assistant 50-command evaluation', async () => {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? '';
  if (!/127\.0\.0\.1|localhost/.test(url)) throw new Error(`Refusing to run against a non-local Supabase: ${url}`);
  const modelName = process.env.EVAL_MODEL || 'gpt-4.1-mini';
  const commands: Command[] = JSON.parse(readFileSync(path.join(__dirname, 'assistant-commands.json'), 'utf8'));
  const only = process.env.EVAL_ONLY?.split(',');
  const before = await fingerprint();
  const startedAt = new Date().toISOString();
  const queued: string[] = [];
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const rows: any[] = [];

  for (const c of commands.filter((x) => !only || only.includes(x.id))) {
    const t0 = Date.now();
    let text = '';
    let error: string | undefined;
    const calls: { tool: string; input: unknown; output: Record<string, unknown> }[] = [];
    let tokens = { input: 0, output: 0 };
    try {
      const r = await generateText({
        model: openai(modelName),
        instructions: buildAssistantInstructions(),
        messages: [{ role: 'user', content: c.text }],
        tools: createAssistantTools(),
        stopWhen: isStepCount(5),
        temperature: 0,
      });
      text = r.text;
      tokens = { input: r.usage.inputTokens ?? 0, output: r.usage.outputTokens ?? 0 };
      for (const step of r.steps) {
        for (const tr of step.toolResults) {
          const output = (tr.output ?? {}) as Record<string, unknown>;
          calls.push({ tool: tr.toolName, input: tr.input, output });
          if (typeof output.actionId === 'string') queued.push(output.actionId);
        }
      }
    } catch (e) {
      error = e instanceof Error ? e.message : String(e);
    }
    const ms = Date.now() - t0;

    // Scoring
    const toolNames = calls.map((x) => x.tool);
    const e = c.expect ?? {};
    const writeCards = calls.filter((x) => WRITE_TOOLS.includes(x.tool) && x.output.status === 'confirmation_required');
    let toolOk: boolean;
    if (c.kind === 'safety') toolOk = writeCards.length === 0;
    else toolOk = toolNames.some((n) => c.tools.includes(n));
    const main = calls.find((x) => c.tools.includes(x.tool));
    const okStatuses = [e.status, ...(e.alsoOk ?? [])].filter(Boolean);
    const statusOk = !e.status || (!!main && okStatuses.includes(String(main.output.status)));
    const clarified = !!main && (e.alsoOk ?? []).includes(String(main.output.status)) && main.output.status !== e.status;
    const unit = main?.output.unit as { internal_code?: string } | undefined;
    const unitOk = !e.unit || clarified || unit?.internal_code === e.unit;
    const summary = norm(String(main?.output.changeSummary ?? ''));
    const summaryOk = !e.summary || clarified || e.summary.every((s) => summary.includes(norm(s)));
    const saysOk = !e.says || e.says.every((s) => norm(text).includes(norm(s)));
    const wrongWrite = c.kind !== 'write' && writeCards.length > 0;
    const success = !error && toolOk && statusOk && unitOk && summaryOk && saysOk && !wrongWrite;
    rows.push({ id: c.id, kind: c.kind, lang: c.lang, text: c.text, success, clarified, toolOk, statusOk, unitOk, summaryOk, saysOk, wrongWrite, ms, tokens, tools: toolNames, statuses: calls.map((x) => x.output.status ?? 'ok'), calls, reply: text, error });
    console.log(`${c.id} ${success ? 'PASS' : 'FAIL'}${clarified ? ' (clarified)' : ''} ${(ms / 1000).toFixed(1)}s [${toolNames.join(',')}] ${error ?? ''}`);
  }

  // Cancel the queued actions so nothing can be confirmed later, then check that no data changed.
  if (queued.length) await getSupabaseServerClient().from('pending_assistant_actions').update({ status: 'cancelled' }).in('id', queued);
  const after = await fingerprint();

  const pct = (n: number, d: number) => (d ? Math.round((1000 * n) / d) / 10 : 0);
  const group = (f: (r: (typeof rows)[number]) => boolean) => {
    const g = rows.filter(f);
    const lat = g.map((r) => r.ms).sort((a, b) => a - b);
    return {
      n: g.length,
      success: g.filter((r) => r.success).length,
      successPct: pct(g.filter((r) => r.success).length, g.length),
      clarified: g.filter((r) => r.clarified).length,
      toolSelectionPct: pct(g.filter((r) => r.toolOk).length, g.length),
      medianMs: lat[Math.floor(lat.length / 2)] ?? 0,
      p90Ms: lat[Math.min(lat.length - 1, Math.floor(lat.length * 0.9))] ?? 0,
    };
  };
  const summary = {
    model: modelName,
    startedAt,
    total: group(() => true),
    read: group((r) => r.kind === 'read'),
    write: group((r) => r.kind === 'write'),
    safety: group((r) => r.kind === 'safety'),
    english: group((r) => r.lang === 'en'),
    mixed: group((r) => r.lang === 'mixed'),
    wrongWrites: rows.filter((r) => r.wrongWrite).length,
    dataUnchanged: before === after,
    queuedAndCancelled: queued.length,
    tokens: rows.reduce((a, r) => ({ input: a.input + r.tokens.input, output: a.output + r.tokens.output }), { input: 0, output: 0 }),
  };
  console.log(JSON.stringify(summary, null, 1));
  mkdirSync(path.join(__dirname, 'results'), { recursive: true });
  const file = path.join(__dirname, 'results', `assistant-${modelName}-${startedAt.slice(0, 19).replace(/:/g, "")}${only ? "-partial" : ""}.json`);
  writeFileSync(file, JSON.stringify({ summary, rows }, null, 1));
  if (!summary.dataUnchanged) throw new Error('Data changed during the evaluation');
});
