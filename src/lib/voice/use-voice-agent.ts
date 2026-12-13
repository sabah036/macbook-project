'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { BargeInGate, NO_CARD_NUDGE, claimsCard, pcmRms, type BargeDecision } from '@/lib/voice/barge-in';

/*
 * Deepgram Voice Agent mode (prototype), an alternative to the classic voice mode in use-voice.ts.
 * One WebSocket to Deepgram does all three jobs: it listens (Flux), thinks (a Deepgram-managed
 * OpenAI model) and speaks (Aura-2), and it decides when the owner has finished a turn. The browser
 * streams the microphone, plays the audio that comes back, runs the assistant's tools through
 * /api/voice/agent/tool, and decides whether an interruption was real (BargeInGate): on
 * "UserStartedSpeaking" the reply is turned down, and only cut if the owner keeps talking.
 */

const AGENT_URL = 'wss://agent.deepgram.com/v1/agent/converse';
const OUTPUT_RATE = 24000; // must match audio.output.sample_rate in /api/voice/agent
const IDLE_END_MS = 60_000;
const INPUT_RATE = 16000; // what public/voice/pcm-worklet.js sends
const DUCK_GAIN = 0.15; // reply volume while checking whether an interruption is real
const FILLER_AFTER_MS = 900; // say "one moment" only if a lookup takes longer than this
const FILLERS = ['One moment.', 'Let me check.', 'Just a second.'];

const ERRORS: Record<string, string> = {
  not_configured: 'Voice is not set up: add DEEPGRAM_API_KEY to .env.local.',
  key_role: 'The Deepgram key cannot create browser tokens. Create a new key with the "Member" role.',
  bad_key: 'The Deepgram key is not valid.',
  service_error: 'The voice agent is not reachable. Try again.',
  NotAllowedError: 'Microphone access is blocked. Allow it in the browser settings.',
  NotFoundError: 'No microphone found.',
  insecure: 'The microphone only works on https pages (or localhost).',
};

export type AgentState = 'off' | 'connecting' | 'listening' | 'thinking' | 'speaking';

export interface AgentToolResult {
  id: string;
  name: string;
  input: unknown;
  output: unknown;
}

export interface AgentLatency {
  total?: number; // seconds, end of the owner's speech to the agent's first audio (Deepgram's own report)
  tool?: number;
}

interface Callbacks {
  onUserText: (text: string) => void;
  onAgentText: (text: string) => void;
  onToolResult: (result: AgentToolResult) => void;
  /** Earlier text turns, so the agent knows what was said before the call started */
  getHistory: () => { role: 'user' | 'assistant'; content: string }[];
}

export function useVoiceAgent(callbacks: Callbacks) {
  const [state, setState] = useState<AgentState>('off');
  const [error, setError] = useState<string | null>(null);
  const [latency, setLatency] = useState<AgentLatency>({});
  const cbRef = useRef(callbacks);
  cbRef.current = callbacks;
  const cleanupRef = useRef<(() => void) | null>(null);

  const stop = useCallback((reason?: string) => {
    cleanupRef.current?.();
    cleanupRef.current = null;
    setState('off');
    if (reason) setError(reason);
  }, []);

  const start = useCallback(async () => {
    setError(null);
    if (!window.isSecureContext) return setError(ERRORS.insecure);
    setState('connecting');

    let stream: MediaStream | null = null;
    let micCtx: AudioContext | null = null;
    let outCtx: AudioContext | null = null;
    let ws: WebSocket | null = null;
    let keepAlive = 0;
    let idleTimer = 0;
    let closedByUs = false;
    let ready = false;
    let audioDone = false;
    let playhead = 0;
    let lastActivity = Date.now();
    let lastAudioAt = 0;
    let outGain: GainNode | null = null;
    let bargeTimer = 0;
    let endTimer = 0;
    let endRequested = false;
    let fillerSentThisTurn = false;
    // Safety net: the agent said "check the card" but no tool made one this turn
    let cardThisTurn = false;
    let nudgedThisTurn = false;
    let nudgeAfterAudio = false;
    const fillerTexts = new Set<string>();
    const fillerTimers = new Map<string, number>();
    const gate = new BargeInGate();
    const playing = new Set<AudioBufferSourceNode>();
    const cancelled = new Set<string>();

    const setGain = (v: number) => {
      if (!outGain || !outCtx) return;
      outGain.gain.cancelScheduledValues(outCtx.currentTime);
      outGain.gain.setTargetAtTime(v, outCtx.currentTime, 0.03);
    };

    const stopPlayback = () => {
      playing.forEach((s) => {
        try {
          s.stop();
        } catch {
          // already stopped
        }
      });
      playing.clear();
      playhead = 0;
    };

    // What to do once the gate has decided about an interruption
    const onBarge = (d: BargeDecision) => {
      if (d === 'stop') {
        // Real interruption: drop the rest of the reply and listen
        stopPlayback();
        audioDone = false;
        if (outGain && outCtx) outGain.gain.setValueAtTime(1, outCtx.currentTime);
        setState('listening');
      } else if (d === 'resume') {
        // Only a noise: bring the reply back to full volume
        setGain(1);
      }
    };

    const cleanup = () => {
      closedByUs = true;
      window.clearInterval(keepAlive);
      window.clearInterval(idleTimer);
      window.clearInterval(bargeTimer);
      window.clearInterval(endTimer);
      fillerTimers.forEach((t) => window.clearTimeout(t));
      gate.reset();
      stopPlayback();
      ws?.close();
      stream?.getTracks().forEach((t) => t.stop());
      void micCtx?.close().catch(() => {});
      void outCtx?.close().catch(() => {});
    };
    cleanupRef.current = cleanup;

    const play = (data: ArrayBuffer) => {
      if (!outCtx) return;
      const pcm = new Int16Array(data);
      if (!pcm.length) return;
      const buf = outCtx.createBuffer(1, pcm.length, OUTPUT_RATE);
      const ch = buf.getChannelData(0);
      for (let i = 0; i < pcm.length; i++) ch[i] = pcm[i] / 0x8000;
      const src = outCtx.createBufferSource();
      src.buffer = buf;
      src.connect(outGain ?? outCtx.destination);
      lastAudioAt = Date.now();
      const at = Math.max(outCtx.currentTime + 0.02, playhead);
      src.start(at);
      playhead = at + buf.duration;
      playing.add(src);
      setState('speaking');
      src.onended = () => {
        playing.delete(src);
        if (!playing.size && audioDone && !endRequested) setState('listening');
      };
    };

    const sendFiller = () => {
      if (fillerSentThisTurn || ws?.readyState !== WebSocket.OPEN) return;
      fillerSentThisTurn = true;
      const message = FILLERS[Math.floor(Math.random() * FILLERS.length)];
      fillerTexts.add(message);
      // "queue": spoken after anything the agent is already saying (Deepgram's advice for filler during function calls)
      ws.send(JSON.stringify({ type: 'InjectAgentMessage', behavior: 'queue', message }));
    };

    // The owner said goodbye: hang up once the goodbye has been spoken (billing is per minute)
    const endAfterGoodbye = (fn: { id: string; name: string }) => {
      endRequested = true;
      if (ws?.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: 'FunctionCallResponse', id: fn.id, name: fn.name, content: JSON.stringify({ status: 'ending' }) }));
      }
      const askedAt = Date.now();
      endTimer = window.setInterval(() => {
        // The goodbye usually arrives about a second after this request, so wait a little longer
        const quiet = !playing.size && Date.now() - Math.max(lastAudioAt, askedAt) > 2500;
        if (quiet || Date.now() - askedAt > 10_000) stop();
      }, 300);
    };

    const runTool = async (fn: { id: string; name: string; arguments?: string; input?: unknown }) => {
      fillerTimers.set(fn.id, window.setTimeout(sendFiller, FILLER_AFTER_MS));
      const args = typeof fn.arguments === 'string' ? fn.arguments : JSON.stringify(fn.input ?? {});
      let content: string;
      try {
        const r = await fetch('/api/voice/agent/tool', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id: fn.id, name: fn.name, arguments: args }),
        });
        const body = (await r.json()) as { input?: unknown; output?: unknown; error?: string };
        if (body.output !== undefined) {
          if ((body.output as { status?: string } | null)?.status === 'confirmation_required') cardThisTurn = true;
          cbRef.current.onToolResult({ id: fn.id, name: fn.name, input: body.input, output: body.output });
          content = JSON.stringify(body.output);
        } else {
          content = JSON.stringify({ error: body.error ?? `HTTP ${r.status}` });
        }
      } catch {
        content = JSON.stringify({ error: 'tool_unreachable' });
      }
      window.clearTimeout(fillerTimers.get(fn.id));
      fillerTimers.delete(fn.id);
      if (cancelled.has(fn.id) || ws?.readyState !== WebSocket.OPEN) return;
      ws.send(JSON.stringify({ type: 'FunctionCallResponse', id: fn.id, name: fn.name, content }));
    };

    try {
      const cfgRes = await fetch('/api/voice/agent', { cache: 'no-store' });
      const cfg = (await cfgRes.json()) as { token?: string; settings?: Record<string, unknown>; error?: string };
      if (!cfgRes.ok || !cfg.token || !cfg.settings) throw new Error(ERRORS[cfg.error ?? ''] ?? ERRORS.service_error);

      const history = cbRef.current.getHistory();
      const settings = cfg.settings as { agent: Record<string, unknown> };
      if (history.length) {
        settings.agent.context = { messages: history.map((h) => ({ type: 'History', role: h.role, content: h.content })) };
      }

      stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 },
      });
      micCtx = new AudioContext();
      outCtx = new AudioContext({ sampleRate: OUTPUT_RATE });
      outGain = outCtx.createGain();
      outGain.connect(outCtx.destination);
      await micCtx.audioWorklet.addModule('/voice/pcm-worklet.js');
      const node = new AudioWorkletNode(micCtx, 'pcm-downsampler');
      micCtx.createMediaStreamSource(stream).connect(node);

      ws = new WebSocket(AGENT_URL, ['bearer', cfg.token]);
      ws.binaryType = 'arraybuffer';

      node.port.onmessage = (e: MessageEvent<ArrayBuffer>) => {
        if (ready && ws?.readyState === WebSocket.OPEN) ws.send(e.data);
        const pcm = new Int16Array(e.data);
        onBarge(gate.addChunk(pcmRms(pcm), (pcm.length / INPUT_RATE) * 1000, Date.now()));
      };
      bargeTimer = window.setInterval(() => onBarge(gate.tick(Date.now())), 100);

      ws.onmessage = (m) => {
        if (typeof m.data !== 'string') {
          play(m.data as ArrayBuffer);
          return;
        }
        const d = JSON.parse(m.data) as {
          type: string;
          role?: 'user' | 'assistant';
          content?: string;
          description?: string;
          functions?: { id: string; name: string; arguments?: string; input?: unknown; client_side?: boolean }[];
          total_latency?: number;
          ttt_tool_latency?: number;
        };
        switch (d.type) {
          case 'Welcome':
            ws?.send(JSON.stringify(settings));
            break;
          case 'SettingsApplied':
            ready = true;
            setState('listening');
            break;
          case 'UserStartedSpeaking':
            lastActivity = Date.now();
            if (playing.size) {
              // Maybe an interruption, maybe a cough or a tap: turn the reply down and let the
              // gate decide from the mic level (cut it if the owner keeps talking, else resume).
              setGain(DUCK_GAIN);
              gate.start(Date.now());
            } else {
              audioDone = false;
              setState('listening');
            }
            break;
          case 'AgentThinking':
            setState('thinking');
            break;
          case 'AgentStartedSpeaking':
            // A new reply means the owner's turn was real: drop what was left of the old one
            if (gate.pending) onBarge(gate.confirm());
            audioDone = false;
            break;
          case 'AgentAudioDone':
            audioDone = true;
            if (nudgeAfterAudio && ws?.readyState === WebSocket.OPEN) {
              nudgeAfterAudio = false;
              ws.send(JSON.stringify({ type: 'InjectUserMessage', content: NO_CARD_NUDGE }));
            }
            if (!playing.size && !endRequested) setState('listening');
            break;
          case 'InjectionRefused':
            // The filler arrived while the owner was talking; nothing to do
            break;
          case 'ConversationText':
            lastActivity = Date.now();
            if (d.content?.trim()) {
              const text = d.content.trim();
              if (d.role === 'user' && text === NO_CARD_NUDGE) {
                // our own hidden nudge coming back: not shown in the chat
              } else if (d.role === 'user') {
                if (gate.pending) onBarge(gate.confirm());
                fillerSentThisTurn = false;
                cardThisTurn = false;
                nudgedThisTurn = false;
                setState('thinking');
                cbRef.current.onUserText(text);
              } else if (fillerTexts.has(text)) {
                // "One moment." is spoken but not added to the chat
              } else {
                if (claimsCard(text) && !cardThisTurn && !nudgedThisTurn) {
                  nudgedThisTurn = true;
                  nudgeAfterAudio = true;
                }
                cbRef.current.onAgentText(text);
              }
            }
            break;
          case 'FunctionCallRequest':
            setState('thinking');
            (d.functions ?? [])
              .filter((f) => f.client_side !== false)
              .forEach((f) => (f.name === 'end_conversation' ? endAfterGoodbye(f) : void runTool(f)));
            break;
          case 'FunctionCallCancelled':
            (d.functions ?? []).forEach((f) => cancelled.add(f.id));
            break;
          case 'LatencyReport':
            if (d.total_latency != null) setLatency((l) => ({ ...l, total: Number(d.total_latency) }));
            if (d.ttt_tool_latency != null) setLatency((l) => ({ ...l, tool: Number(d.ttt_tool_latency) }));
            break;
          case 'Error':
            stop(`Voice agent error: ${d.description ?? 'unknown'}`);
            break;
          case 'Warning':
            console.warn('Deepgram agent warning', d.description);
            break;
        }
      };
      ws.onerror = () => {
        if (!closedByUs) stop(ERRORS.service_error);
      };
      ws.onclose = (e) => {
        if (!closedByUs) stop(e.code === 1008 || e.code === 4001 ? ERRORS.bad_key : 'The voice agent disconnected. Tap Talk to start again.');
      };
      keepAlive = window.setInterval(() => {
        if (ws?.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ type: 'KeepAlive' }));
      }, 5000);
      idleTimer = window.setInterval(() => {
        // Billing is per minute of open connection, so don't leave it open when nobody is talking
        if (!playing.size && Date.now() - lastActivity > IDLE_END_MS) stop('Conversation ended after a minute of silence.');
      }, 2000);
    } catch (e) {
      const name = e instanceof Error ? e.name : '';
      stop(ERRORS[name] ?? (e instanceof Error ? e.message : String(e)));
    }
  }, [stop]);

  useEffect(() => () => cleanupRef.current?.(), []);
  return { state, error, latency, start, stop: () => stop(), clearError: () => setError(null) };
}
