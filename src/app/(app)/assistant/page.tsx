'use client';

import { useChat } from '@ai-sdk/react';
import { DefaultChatTransport, type UIMessage } from 'ai';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { ArrowRight, Check, Loader2, Mic, Plus, RotateCcw, Send, Sparkles, Square, Trash2, Undo2, X } from 'lucide-react';
import { SpeechQueue, takeSentences, useLiveEars } from '@/lib/voice/use-voice';
import { useVoiceAgent } from '@/lib/voice/use-voice-agent';
import { ConditionBadge } from '@/components/units/ConditionBadge';

const VOICE_MODE_KEY = 'macintake:voice-mode';
type VoiceMode = 'classic' | 'agent';

// Chat history + confirmation-card state are kept only on this device, so the
// conversation survives a reload/navigation without needing a server-side store.
const STORAGE_KEY = 'macintake:assistant-chat:v1';
const MAX_STORED_MESSAGES = 80;

interface ConfirmationPayload {
  status: 'confirmation_required';
  actionId: string;
  tool: 'mark_sold' | 'add_macbook' | 'add_sealed_macbook' | 'update_unit' | 'archive_unit';
  unit: { id: string | null; internal_code: string; serial_number: string | null; title: string };
  changeSummary: string;
  warning?: string;
}

interface SerialPayload {
  status: 'found';
  unit: {
    id: string;
    internal_code: string;
    serial_number: string | null;
    title: string;
    status: string;
    is_sold: boolean;
    price: string;
    days_in_stock: number;
  };
  sale: { sold_price: string; sold_on: string; channel: string; payment: string | null; customer: string | null } | null;
}

type ActionState = { state: 'pending' | 'working' | 'confirmed' | 'undone' | 'cancelled' | 'error'; error?: string; unitId?: string; code?: string };

const CARD_TITLE: Record<ConfirmationPayload['tool'], string> = {
  mark_sold: 'Record this sale?',
  add_macbook: 'Add this MacBook?',
  add_sealed_macbook: 'List this new MacBook for sale?',
  update_unit: 'Make this change?',
  archive_unit: 'Archive this MacBook?',
};

const TOOL_BUSY: Record<string, string> = {
  check_serial: 'Looking up serial…',
  search_units: 'Searching stock…',
  inventory_summary: 'Counting stock…',
  recommend_for_buyer: 'Ranking MacBooks…',
  sales_report: 'Adding up sales…',
  mark_sold: 'Preparing sale…',
  add_macbook: 'Checking specs…',
  add_sealed_macbook: 'Checking Apple\'s list…',
  update_unit: 'Preparing change…',
  archive_unit: 'Preparing change…',
};

const SUGGESTIONS: { label: string; prompt: string; send: boolean }[] = [
  { label: 'Sales this month', prompt: 'How much did we sell this month?', send: true },
  { label: 'Is a serial sold?', prompt: 'Is serial ', send: false },
  { label: "What's for sale?", prompt: 'What MacBooks are for sale right now?', send: true },
  { label: 'Recommend for a buyer', prompt: 'Student, budget 1.2 lakh: what should I offer?', send: true },
  { label: 'Mark sold', prompt: 'Mark serial  sold for ', send: false },
  { label: 'Add a MacBook', prompt: 'Add a MacBook Air M2 13-inch, 8 GB, 256 GB, serial ', send: false },
];

/** Minimal formatting for model text: **bold** and "- " list lines */
function RichText({ text }: { text: string }) {
  const lines = text.split('\n');
  const inline = (line: string) =>
    line.split(/(\*\*[^*]+\*\*)/g).map((part, i) =>
      part.startsWith('**') && part.endsWith('**') ? <strong key={i}>{part.slice(2, -2)}</strong> : part,
    );
  return (
    <div className="space-y-1">
      {lines.map((line, i) => {
        const bullet = line.match(/^\s*(?:[-•*]|\d+\.)\s+(.*)/);
        if (bullet) {
          return (
            <div key={i} className="flex gap-1.5 pl-1">
              <span className="text-slate-400">•</span>
              <span>{inline(bullet[1])}</span>
            </div>
          );
        }
        return line.trim() ? <p key={i}>{inline(line)}</p> : null;
      })}
    </div>
  );
}

interface ListRow {
  id?: string;
  internal_code: string;
  title: string;
  price: string;
  condition?: string;
  status?: string;
  match?: string;
}

/** The MacBooks a search or a Buyer match returned, so "they're on screen" is true */
function UnitListCard({ heading, rows, footer, moreHref }: { heading: string; rows: ListRow[]; footer?: string; moreHref?: string }) {
  if (!rows.length) return null;
  return (
    <div className="mt-2 w-full max-w-sm overflow-hidden rounded-2xl border border-slate-200 bg-white text-xs shadow-sm">
      <div className="border-b border-slate-100 px-3 py-2 font-semibold text-slate-700">{heading}</div>
      <ul className="divide-y divide-slate-100">
        {rows.map((u, i) => {
          const body = (
            <>
              <div className="flex items-start justify-between gap-2">
                <span className="text-[13px] font-semibold leading-snug text-slate-900">
                  {u.match ? <span className="mr-1 text-sky-700">{i + 1}.</span> : null}
                  {u.title}
                </span>
                <span className="shrink-0 font-bold text-slate-900">{u.price}</span>
              </div>
              <div className="mt-1 flex items-center gap-1.5 text-slate-500">
                {u.condition && <ConditionBadge grade={u.condition === 'New' ? 'sealed' : null} showGrade={false} className="!px-1.5 !py-0 !text-[10px]" />}
                <span className="font-mono">{u.internal_code}</span>
                {u.status && u.status !== 'For sale' && <span>· {u.status}</span>}
                {u.match && <span className="ml-auto font-semibold text-slate-700">{u.match} match</span>}
              </div>
            </>
          );
          return (
            <li key={u.id ?? u.internal_code}>
              {u.id ? (
                <Link href={`/units/${u.id}`} className="block px-3 py-2 active:bg-slate-50">
                  {body}
                </Link>
              ) : (
                <div className="px-3 py-2">{body}</div>
              )}
            </li>
          );
        })}
      </ul>
      {(footer || moreHref) && (
        <div className="flex items-center justify-between gap-2 border-t border-slate-100 px-3 py-2 text-slate-500">
          <span>{footer}</span>
          {moreHref && (
            <Link href={moreHref} className="inline-flex shrink-0 items-center gap-1 font-semibold text-sky-700">
              Open Stock <ArrowRight className="h-3 w-3" />
            </Link>
          )}
        </div>
      )}
    </div>
  );
}

function SerialCard({ data }: { data: SerialPayload }) {
  const { unit, sale } = data;
  const pill = unit.is_sold
    ? 'bg-violet-100 text-violet-800'
    : unit.status === 'For sale'
      ? 'bg-emerald-100 text-emerald-800'
      : unit.status === 'On hold'
        ? 'bg-amber-100 text-amber-800'
        : 'bg-slate-100 text-slate-700';
  return (
    <Link
      href={`/units/${unit.id}`}
      className="mt-2 block w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-3 text-xs shadow-sm"
    >
      <div className="flex items-center justify-between gap-2">
        <span className={`rounded-full px-2 py-0.5 font-semibold ${pill}`}>{unit.status}</span>
        <span className="font-mono text-slate-500">{unit.internal_code}</span>
      </div>
      <div className="mt-1.5 text-sm font-semibold text-slate-900">{unit.title}</div>
      {unit.serial_number && <div className="font-mono text-slate-500">SN {unit.serial_number}</div>}
      {sale ? (
        <div className="mt-2 rounded-lg bg-slate-50 px-2.5 py-2 text-slate-700">
          Sold {sale.sold_on} for <strong>{sale.sold_price}</strong> · {sale.channel}
          {sale.payment ? ` · ${sale.payment}` : ''}
          {sale.customer ? ` · ${sale.customer}` : ''}
        </div>
      ) : (
        <div className="mt-1 text-slate-600">
          {unit.price} · {unit.days_in_stock} days in stock
        </div>
      )}
      <div className="mt-2 flex items-center gap-1 font-semibold text-sky-700">
        Open <ArrowRight className="h-3 w-3" />
      </div>
    </Link>
  );
}

export default function AssistantPage() {
  const { messages, sendMessage, status, error, regenerate, setMessages, stop } = useChat({
    transport: new DefaultChatTransport({ api: '/api/assistant/chat' }),
  });
  const [input, setInput] = useState('');
  const submit = (e?: React.FormEvent) => {
    e?.preventDefault();
    const text = input.trim();
    if (!text || busy) return;
    void sendMessage({ text });
    setInput('');
  };
  const [actions, setActions] = useState<Record<string, ActionState>>({});
  const [loadedFromStorage, setLoadedFromStorage] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const busy = status === 'submitted' || status === 'streaming';

  // Live voice conversation (English): Deepgram listens, the Assistant answers (OpenAI when
  // configured, for speed), the reply is spoken with the browser's own voice — OpenAI's paid
  // speech is never used here, to keep the OpenAI key for text replies only.
  const ttsOpenAI = false;
  const [speaking, setSpeaking] = useState(false);
  const mouthRef = useRef<SpeechQueue | null>(null);
  // The voice turn being spoken: index of the first message that belongs to it, and how much text was spoken
  const voiceTurn = useRef<{ from: number; spoken: number } | null>(null);
  const live = useRef({ busy, stop, count: messages.length });
  live.current = { busy, stop, count: messages.length };
  const ears = useLiveEars({
    onUtterance: (text) => {
      mouthRef.current?.stop();
      if (live.current.busy) live.current.stop();
      voiceTurn.current = { from: live.current.count + 1, spoken: 0 };
      void sendMessage({ text }, { body: { voice: true } });
    },
    onSpeech: (partial) => {
      // The owner started talking over the reply (2+ words, so a cough or echo doesn't count): stop speaking
      if (partial.trim().split(/\s+/).length >= 2) {
        mouthRef.current?.stop();
        voiceTurn.current = null;
      }
    },
  });
  const talking = ears.state !== 'off';

  // Deepgram Voice Agent mode (prototype): Deepgram listens, thinks and speaks on one connection;
  // the same assistant tools run here, and their results are added to the chat as tool parts,
  // so Confirm cards appear exactly as in typed chat.
  const [voiceMode, setVoiceMode] = useState<VoiceMode>('agent');
  useEffect(() => {
    if (localStorage.getItem(VOICE_MODE_KEY) === 'classic') setVoiceMode('classic');
  }, []);
  const messagesRef = useRef(messages);
  messagesRef.current = messages;
  const addMessage = (role: 'user' | 'assistant', parts: UIMessage['parts']) =>
    setMessages((prev) => [...prev, { id: crypto.randomUUID(), role, parts } as UIMessage]);
  const agent = useVoiceAgent({
    onUserText: (text) => addMessage('user', [{ type: 'text', text }]),
    onAgentText: (text) => addMessage('assistant', [{ type: 'text', text }]),
    onToolResult: ({ id, name, input, output }) =>
      addMessage('assistant', [
        { type: `tool-${name}`, toolCallId: id, state: 'output-available', input, output } as unknown as UIMessage['parts'][number],
      ]),
    getHistory: () =>
      messagesRef.current
        .map((m) => ({
          role: m.role as 'user' | 'assistant',
          content: m.parts
            .filter((p): p is { type: 'text'; text: string } => p.type === 'text')
            .map((p) => p.text)
            .join('\n')
            .trim(),
        }))
        .filter((m) => (m.role === 'user' || m.role === 'assistant') && m.content)
        .slice(-12),
  });
  const agentTalking = agent.state !== 'off';
  const anyTalking = talking || agentTalking;
  const toggleVoiceMode = () => {
    const next: VoiceMode = voiceMode === 'agent' ? 'classic' : 'agent';
    setVoiceMode(next);
    localStorage.setItem(VOICE_MODE_KEY, next);
  };
  // Speak the reply sentence by sentence while it streams in
  useEffect(() => {
    const turn = voiceTurn.current;
    if (!turn || !mouthRef.current) return;
    const last = messages[messages.length - 1];
    const final = status === 'ready' || status === 'error';
    if (status === 'error') {
      mouthRef.current.say('Sorry, I could not get an answer. Please try again.');
      voiceTurn.current = null;
      return;
    }
    if (messages.length - 1 < turn.from || last?.role !== 'assistant') return;
    const text = last.parts
      .filter((p): p is { type: 'text'; text: string } => p.type === 'text')
      .map((p) => p.text)
      .join('\n');
    const { sentences, next } = takeSentences(text, turn.spoken, final);
    turn.spoken = next;
    sentences.forEach((x) => mouthRef.current?.say(x));
    if (final) voiceTurn.current = null;
  }, [messages, status]);
  useEffect(() => () => mouthRef.current?.stop(), []);
  const toggleTalk = () => {
    if (agentTalking) {
      agent.stop();
      return;
    }
    if (!talking && voiceMode === 'agent') {
      ears.clearError();
      void agent.start();
      return;
    }
    if (talking) {
      ears.stop();
      mouthRef.current?.stop();
      voiceTurn.current = null;
      return;
    }
    if (!mouthRef.current) mouthRef.current = new SpeechQueue(ttsOpenAI, setSpeaking);
    mouthRef.current.unlock(); // must happen inside the tap for phones
    void ears.start();
  };

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages, status]);

  // Restore the saved chat once, after mount (reading localStorage during the
  // initial render would mismatch the server-rendered empty state).
  useEffect(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const saved = JSON.parse(raw) as { messages?: UIMessage[]; actions?: Record<string, ActionState> };
        if (saved.messages?.length) setMessages(saved.messages);
        if (saved.actions) setActions(saved.actions);
      }
    } catch {
      // corrupt or blocked storage — start with an empty chat
    }
    setLoadedFromStorage(true);
  }, [setMessages]);

  // Save after every change, once the initial restore above has run (otherwise
  // this would fire first with the empty initial state and overwrite the save)
  useEffect(() => {
    if (!loadedFromStorage) return;
    try {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({ messages: messages.slice(-MAX_STORED_MESSAGES), actions }),
      );
    } catch {
      // storage full/unavailable — chat still works, it just won't persist
    }
  }, [loadedFromStorage, messages, actions]);

  const setAction = (id: string, s: ActionState) => setActions((a) => ({ ...a, [id]: s }));

  const clearChat = () => {
    if (messages.length === 0) return;
    if (!window.confirm('Clear this chat? Nothing already confirmed is undone — this only clears what is shown here.')) {
      return;
    }
    setMessages([]);
    setActions({});
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch {
      // ignore
    }
  };

  const confirm = async (p: ConfirmationPayload) => {
    setAction(p.actionId, { state: 'working' });
    const res = await fetch(`/api/assistant/actions/${p.actionId}/confirm`, { method: 'POST' });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setAction(p.actionId, { state: 'error', error: data.error || 'Could not apply the change' });
      return;
    }
    setAction(p.actionId, {
      state: 'confirmed',
      unitId: data.unitId ?? p.unit.id ?? undefined,
      code: data.internalCode,
    });
  };

  const undo = async (p: ConfirmationPayload) => {
    const prev = actions[p.actionId];
    setAction(p.actionId, { ...prev, state: 'working' });
    const res = await fetch(`/api/assistant/actions/${p.actionId}/undo`, { method: 'POST' });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setAction(p.actionId, { ...prev, state: 'confirmed', error: data.error || 'Undo failed' });
      return;
    }
    setAction(p.actionId, { state: 'undone' });
  };

  const applySuggestion = (s: (typeof SUGGESTIONS)[number]) => {
    if (s.send) {
      void sendMessage({ text: s.prompt });
      return;
    }
    setInput(s.prompt);
    requestAnimationFrame(() => {
      const el = inputRef.current;
      if (!el) return;
      el.focus();
      // Put the cursor where the serial goes
      const pos = s.prompt.indexOf('  ') >= 0 ? s.prompt.indexOf('  ') + 1 : s.prompt.length;
      el.setSelectionRange(pos, pos);
    });
  };

  const renderConfirmation = (p: ConfirmationPayload, key: string) => {
    const a = actions[p.actionId] ?? { state: 'pending' };
    return (
      <div key={key} className="mt-2 w-full max-w-sm rounded-2xl border border-amber-300 bg-amber-50 p-3 text-xs">
        <div className="flex items-center justify-between">
          <span className="text-sm font-semibold text-slate-900">{CARD_TITLE[p.tool]}</span>
          {p.unit.internal_code !== 'New' && (
            <span className="font-mono text-slate-500">{p.unit.internal_code}</span>
          )}
        </div>
        <div className="mt-1 text-slate-800">{p.unit.title}</div>
        {p.unit.serial_number && <div className="font-mono text-slate-500">SN {p.unit.serial_number}</div>}
        <div className="mt-1.5 font-medium text-amber-900">{p.changeSummary}</div>
        {p.warning && <div className="mt-1 text-rose-700">{p.warning}</div>}

        {(a.state === 'pending' || a.state === 'working') && (
          <div className="mt-2.5 flex gap-2">
            <button
              type="button"
              disabled={a.state === 'working'}
              onClick={() => confirm(p)}
              className="inline-flex flex-1 items-center justify-center gap-1 rounded-xl bg-slate-900 py-2.5 text-sm font-semibold text-white disabled:opacity-60"
            >
              {a.state === 'working' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
              Confirm
            </button>
            <button
              type="button"
              disabled={a.state === 'working'}
              onClick={() => setAction(p.actionId, { state: 'cancelled' })}
              className="inline-flex items-center gap-1 rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm font-semibold text-slate-800"
            >
              <X className="h-4 w-4" /> Cancel
            </button>
          </div>
        )}

        {a.state === 'confirmed' && (
          <div className="mt-2.5 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1 font-semibold text-emerald-700">
                <Check className="h-4 w-4" />
                {p.tool === 'add_macbook' ? `Added as ${a.code}` : p.tool === 'add_sealed_macbook' ? `For sale as ${a.code}` : p.tool === 'mark_sold' ? 'Sale recorded' : 'Done'}
              </span>
              <button
                type="button"
                onClick={() => undo(p)}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 font-semibold text-slate-700"
              >
                <Undo2 className="h-3.5 w-3.5" /> Undo
              </button>
            </div>
            {a.unitId && (
              <Link
                href={p.tool === 'add_macbook' ? `/intake/${a.unitId}` : `/units/${a.unitId}`}
                className="flex items-center justify-center gap-1 rounded-xl bg-white py-2 font-semibold text-sky-700 ring-1 ring-sky-200"
              >
                {p.tool === 'add_macbook' ? 'Add photos & publish' : 'Open MacBook'} <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            )}
            {a.error && <div className="text-rose-700">{a.error}</div>}
          </div>
        )}
        {a.state === 'undone' && <div className="mt-2 font-medium text-slate-600">Undone. Nothing changed.</div>}
        {a.state === 'cancelled' && <div className="mt-2 text-slate-500">Cancelled.</div>}
        {a.state === 'error' && <div className="mt-2 font-medium text-rose-700">{a.error}</div>}
      </div>
    );
  };

  const lastIsUser = messages[messages.length - 1]?.role === 'user';

  return (
    <div className="flex h-[calc(100dvh-7.5rem)] flex-col md:h-[calc(100dvh-3rem)]">
      <div className="mb-3 flex items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Assistant</h1>
          <p className="text-xs text-slate-500">Ask about sales and stock. Changes always ask you to confirm.</p>
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            onClick={toggleVoiceMode}
            disabled={anyTalking}
            aria-label={`Voice mode: ${voiceMode === 'agent' ? 'Agent' : 'Classic'}. Tap to switch.`}
            title="Classic: Deepgram listens, our assistant answers, browser voice. Agent: Deepgram's Voice Agent does all three (prototype)."
            className="rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-xs font-semibold text-slate-700 disabled:opacity-50"
          >
            Voice: {voiceMode === 'agent' ? 'Agent' : 'Classic'}
          </button>
          {messages.length > 0 && (
            <button
              type="button"
              onClick={clearChat}
              aria-label="Clear chat"
              className="rounded-xl border border-slate-300 bg-white p-2 text-slate-500"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          )}
          <Link
            href="/intake"
            className="inline-flex items-center gap-1 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800"
          >
            <Plus className="h-3.5 w-3.5" /> Add with camera
          </Link>
        </div>
      </div>

      <div className="flex-1 space-y-3 overflow-y-auto rounded-2xl border border-slate-200 bg-white p-3.5">
        {messages.length === 0 && (
          <div className="flex h-full flex-col items-center justify-center gap-3 px-4 text-center">
            <Sparkles className="h-7 w-7 text-sky-500" />
            <div>
              <div className="font-semibold text-slate-900">What do you want to know?</div>
              <div className="mt-1 text-xs text-slate-500">
                Try a serial number, “sales last week”, or “mark C02… sold for 95k”.
              </div>
            </div>
          </div>
        )}

        {messages.map((m) => (
          <div key={m.id} className={`flex flex-col ${m.role === 'user' ? 'items-end' : 'items-start'}`}>
            {m.parts.map((part, idx) => {
              if (part.type === 'text') {
                if (!part.text.trim()) return null;
                return (
                  <div
                    key={idx}
                    className={`mt-1 max-w-[85%] rounded-2xl px-3.5 py-2.5 text-sm ${
                      m.role === 'user' ? 'whitespace-pre-wrap bg-slate-900 text-white' : 'bg-slate-100 text-slate-900'
                    }`}
                  >
                    {m.role === 'user' ? part.text : <RichText text={part.text} />}
                  </div>
                );
              }
              if (!part.type.startsWith('tool-')) return null;
              const tp = part as unknown as {
                type: string;
                toolCallId: string;
                state: string;
                output?: unknown;
                errorText?: string;
              };
              const toolName = tp.type.slice('tool-'.length);
              if (tp.state === 'output-error') {
                return (
                  <div key={tp.toolCallId} className="mt-1.5 text-xs text-rose-700">
                    Couldn&apos;t {toolName.replace('_', ' ')}: {tp.errorText}
                  </div>
                );
              }
              if (tp.state !== 'output-available') {
                return (
                  <div key={tp.toolCallId} className="mt-1.5 inline-flex items-center gap-1.5 text-xs text-slate-500">
                    <Loader2 className="h-3.5 w-3.5 animate-spin" /> {TOOL_BUSY[toolName] ?? 'Working…'}
                  </div>
                );
              }
              const r = tp.output as { status?: string } | undefined;
              if (r?.status === 'confirmation_required') {
                return renderConfirmation(r as ConfirmationPayload, tp.toolCallId);
              }
              if (r?.status === 'use_camera') {
                return (
                  <Link
                    key={tp.toolCallId}
                    href="/intake/new"
                    className="mt-2 flex items-center justify-center gap-1.5 rounded-xl bg-sky-600 py-2.5 text-sm font-semibold text-white"
                  >
                    Open camera for a used MacBook <ArrowRight className="h-4 w-4" />
                  </Link>
                );
              }
              if (toolName === 'check_serial' && r?.status === 'found') {
                return <SerialCard key={tp.toolCallId} data={r as SerialPayload} />;
              }
              if (toolName === 'search_units') {
                const s = r as { total?: number; units?: ListRow[]; price_range?: { min: string; max: string } | null };
                const rows = (s.units ?? []).slice(0, 6);
                const total = s.total ?? rows.length;
                const cond = (tp as unknown as { input?: { condition?: string } }).input?.condition;
                return (
                  <UnitListCard
                    key={tp.toolCallId}
                    heading={total > rows.length ? `Newest ${rows.length} of ${total} MacBooks` : `${total} MacBook${total === 1 ? '' : 's'}`}
                    rows={rows}
                    footer={s.price_range ? `${s.price_range.min} – ${s.price_range.max}` : undefined}
                    moreHref={total > rows.length ? `/inventory${cond === 'new' || cond === 'used' ? `?condition=${cond}` : ''}` : undefined}
                  />
                );
              }
              if (toolName === 'recommend_for_buyer') {
                const s = r as { use_case?: string; considered?: number; top?: ListRow[] };
                return (
                  <UnitListCard
                    key={tp.toolCallId}
                    heading={`Best for ${s.use_case ?? 'this buyer'}`}
                    rows={s.top ?? []}
                    footer={s.considered ? `Ranked from ${s.considered} that fit (TOPSIS)` : undefined}
                  />
                );
              }
              return null;
            })}
          </div>
        ))}

        {busy && lastIsUser && (
          <div className="inline-flex items-center gap-1.5 rounded-2xl bg-slate-100 px-3.5 py-2.5 text-xs text-slate-500">
            <Loader2 className="h-3.5 w-3.5 animate-spin" /> Thinking…
          </div>
        )}
        {error && (
          <div className="flex items-center justify-between gap-2 rounded-xl bg-rose-50 px-3 py-2 text-xs text-rose-800">
            <span>{error.message || 'Something went wrong.'}</span>
            <button
              type="button"
              onClick={() => regenerate()}
              className="inline-flex items-center gap-1 rounded-lg bg-white px-2.5 py-1 font-semibold ring-1 ring-rose-200"
            >
              <RotateCcw className="h-3.5 w-3.5" /> Retry
            </button>
          </div>
        )}
        <div ref={bottomRef} />
      </div>

      <div className="-mx-1 mt-2 flex gap-1.5 overflow-x-auto px-1 pb-1">
        {SUGGESTIONS.map((s) => (
          <button
            key={s.label}
            type="button"
            disabled={busy}
            onClick={() => applySuggestion(s)}
            className="shrink-0 rounded-full border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 disabled:opacity-50"
          >
            {s.label}
          </button>
        ))}
      </div>

      {(talking || ears.error) && (
        <div
          role="status"
          aria-live="polite"
          className={`mt-1.5 rounded-lg px-3 py-2 text-xs ${ears.error ? 'bg-rose-50 text-rose-700' : 'bg-sky-50 text-sky-900'}`}
        >
          {ears.error ? (
            <div className="flex items-center gap-2">
              <span className="flex-1">{ears.error}</span>
              <button type="button" aria-label="Dismiss" onClick={ears.clearError}>
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          ) : (
            <>
              <div className="flex items-center gap-2 font-semibold">
                {ears.state === 'connecting' ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" /> Connecting…
                  </>
                ) : speaking ? (
                  <>
                    <span className="h-2 w-2 animate-pulse rounded-full bg-sky-500" /> Speaking… talk to interrupt
                  </>
                ) : busy ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" /> Thinking…
                  </>
                ) : (
                  <>
                    <span className="h-2 w-2 animate-pulse rounded-full bg-rose-500" /> Listening… speak in English
                  </>
                )}
                <span className="ml-auto font-normal text-slate-500">{ttsOpenAI ? 'Deepgram + OpenAI' : 'Deepgram'}</span>
              </div>
              {ears.partial && <p className="mt-1 text-slate-700">“{ears.partial}”</p>}
            </>
          )}
        </div>
      )}

      {(agentTalking || agent.error) && (
        <div
          role="status"
          aria-live="polite"
          className={`mt-1.5 rounded-lg px-3 py-2 text-xs ${agent.error ? 'bg-rose-50 text-rose-700' : 'bg-violet-50 text-violet-900'}`}
        >
          {agent.error ? (
            <div className="flex items-center gap-2">
              <span className="flex-1">{agent.error}</span>
              <button type="button" aria-label="Dismiss" onClick={agent.clearError}>
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-2 font-semibold">
              {agent.state === 'connecting' ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" /> Connecting…
                </>
              ) : agent.state === 'speaking' ? (
                <>
                  <span className="h-2 w-2 animate-pulse rounded-full bg-violet-500" /> Speaking… talk to interrupt
                </>
              ) : agent.state === 'thinking' ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" /> Thinking…
                </>
              ) : (
                <>
                  <span className="h-2 w-2 animate-pulse rounded-full bg-rose-500" /> Listening… speak in English
                </>
              )}
              <span className="ml-auto font-normal text-slate-500">
                Deepgram Agent{agent.latency.total != null ? ` · ${agent.latency.total.toFixed(1)} s` : ''}
              </span>
            </div>
          )}
        </div>
      )}

      <form onSubmit={submit} className="mt-1.5 flex gap-2">
        <button
          type="button"
          aria-label={anyTalking ? 'End voice conversation' : 'Start voice conversation'}
          aria-pressed={anyTalking}
          onClick={toggleTalk}
          className={`rounded-xl px-3.5 ${anyTalking ? 'bg-rose-600 text-white' : 'bg-white text-slate-800 ring-1 ring-slate-300'}`}
        >
          {anyTalking ? <Square className="h-4 w-4 fill-current" /> : <Mic className="h-4 w-4" />}
        </button>
        <input
          ref={inputRef}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Ask, or type a serial number…"
          enterKeyHint="send"
          className="flex-1 rounded-xl border border-slate-300 bg-white px-3.5 py-3 text-base md:text-sm"
        />
        <button
          type="submit"
          aria-label="Send"
          disabled={busy || !input.trim()}
          className="rounded-xl bg-slate-900 px-4 text-white disabled:opacity-40"
        >
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
        </button>
      </form>
    </div>
  );
}
