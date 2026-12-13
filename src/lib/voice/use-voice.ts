'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

/*
 * Live English voice conversation for the Assistant.
 *  - Ears: the mic streams 16 kHz audio to Deepgram (Nova-3) over a WebSocket opened with a
 *    30-second token from /api/voice/token; words appear while the owner speaks and Deepgram
 *    marks the end of each utterance.
 *  - Mouth: replies are spoken sentence by sentence with OpenAI speech (/api/voice/speak),
 *    or the browser's English voice when OpenAI is not configured.
 *  - Interrupting: when the owner starts talking while a reply plays, the reply stops.
 */

const IDLE_END_MS = 60_000; // end the conversation after a minute without speech (saves cost)
const KEYTERMS = ['MacBook', 'MacBook Air', 'MacBook Pro', 'M1', 'M2', 'M3', 'M4', 'M5', 'lakh', 'serial', 'discount'];

const ERRORS: Record<string, string> = {
  not_configured: 'Voice is not set up: add DEEPGRAM_API_KEY to .env.local.',
  key_role: 'The Deepgram key cannot create browser tokens. Create a new key with the "Member" role.',
  bad_key: 'The Deepgram key is not valid.',
  service_error: 'The speech service is not reachable. Try again.',
  NotAllowedError: 'Microphone access is blocked. Allow it in the browser settings.',
  NotFoundError: 'No microphone found.',
  insecure: 'The microphone only works on https pages (or localhost).',
};

export type EarsState = 'off' | 'connecting' | 'on';

/** Live speech-to-text. `onUtterance` gets each finished sentence; `onSpeech` fires on live words (for interrupting). */
export function useLiveEars(opts: { onUtterance: (text: string) => void; onSpeech: (partial: string) => void }) {
  const [state, setState] = useState<EarsState>('off');
  const [partial, setPartial] = useState('');
  const [error, setError] = useState<string | null>(null);
  const cbRef = useRef(opts);
  cbRef.current = opts;
  const cleanupRef = useRef<(() => void) | null>(null);

  const stop = useCallback((reason?: string) => {
    cleanupRef.current?.();
    cleanupRef.current = null;
    setState('off');
    setPartial('');
    if (reason) setError(reason);
  }, []);

  const start = useCallback(async () => {
    setError(null);
    if (!window.isSecureContext) return setError(ERRORS.insecure);
    setState('connecting');
    let stream: MediaStream | null = null;
    let ctx: AudioContext | null = null;
    let ws: WebSocket | null = null;
    let timer = 0;
    let closedByUs = false;
    const cleanup = () => {
      closedByUs = true;
      window.clearInterval(timer);
      if (ws && ws.readyState === WebSocket.OPEN) {
        try {
          ws.send(JSON.stringify({ type: 'CloseStream' }));
        } catch {
          // already closing
        }
      }
      ws?.close();
      stream?.getTracks().forEach((t) => t.stop());
      void ctx?.close().catch(() => {});
    };
    cleanupRef.current = cleanup;

    try {
      const tokenRes = await fetch('/api/voice/token', { cache: 'no-store' });
      const tok = (await tokenRes.json()) as { token?: string; error?: string };
      if (!tokenRes.ok || !tok.token) throw new Error(ERRORS[tok.error ?? ''] ?? ERRORS.service_error);

      stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 },
      });
      ctx = new AudioContext();
      await ctx.audioWorklet.addModule('/voice/pcm-worklet.js');
      const node = new AudioWorkletNode(ctx, 'pcm-downsampler');
      ctx.createMediaStreamSource(stream).connect(node);

      const params = new URLSearchParams({
        model: 'nova-3',
        language: 'en',
        encoding: 'linear16',
        sample_rate: '16000',
        interim_results: 'true',
        smart_format: 'true',
        endpointing: '200', // ms of silence that ends a sentence (Deepgram's recommended floor for conversational agents)
        utterance_end_ms: '1000', // fallback if endpointing misses it; 1000ms is Deepgram's minimum useful value
        vad_events: 'true',
      });
      KEYTERMS.forEach((k) => params.append('keyterm', k));
      ws = new WebSocket(`wss://api.deepgram.com/v1/listen?${params}`, ['bearer', tok.token]);
      ws.binaryType = 'arraybuffer';

      let finals: string[] = [];
      let lastSpeech = Date.now();
      const flush = () => {
        const text = finals.join(' ').replace(/\s+/g, ' ').trim();
        finals = [];
        setPartial('');
        if (text) cbRef.current.onUtterance(text);
      };

      node.port.onmessage = (e: MessageEvent<ArrayBuffer>) => {
        if (ws?.readyState === WebSocket.OPEN) ws.send(e.data);
      };
      ws.onopen = () => setState('on');
      ws.onmessage = (m) => {
        const d = JSON.parse(String(m.data)) as {
          type: string;
          is_final?: boolean;
          speech_final?: boolean;
          channel?: { alternatives?: { transcript?: string }[] };
        };
        if (d.type === 'Results') {
          const text = d.channel?.alternatives?.[0]?.transcript?.trim() ?? '';
          if (text) {
            lastSpeech = Date.now();
            const live = [...finals, text].join(' ');
            setPartial(live);
            cbRef.current.onSpeech(live);
          }
          if (d.is_final && text) finals.push(text);
          if (d.speech_final) flush();
        } else if (d.type === 'UtteranceEnd') {
          flush();
        }
      };
      ws.onerror = () => {
        if (!closedByUs) stop(ERRORS.service_error);
      };
      ws.onclose = (e) => {
        if (!closedByUs) stop(e.code === 1008 || e.code === 4001 ? ERRORS.bad_key : 'The voice connection closed. Tap Talk to start again.');
      };
      timer = window.setInterval(() => {
        if (Date.now() - lastSpeech > IDLE_END_MS) stop('Conversation ended after a minute of silence.');
      }, 2000);
    } catch (e) {
      const name = e instanceof Error ? e.name : '';
      stop(ERRORS[name] ?? (e instanceof Error ? e.message : String(e)));
    }
  }, [stop]);

  useEffect(() => () => cleanupRef.current?.(), []);
  return { state, partial, error, start, stop: () => stop(), clearError: () => setError(null) };
}

/** Plain text for speaking: drop markdown, links, symbols. */
export function speakable(text: string): string {
  return text
    .replace(/```[\s\S]*?```/g, '')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/[*_`#>|•]/g, '')
    .replace(/৳\s?([\d,]+)/g, '$1 taka')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Split streamed text into sentences that are complete, starting at `from`.
 * Returns the sentences and the new offset. A full stop inside a number ("1.2") does not split.
 * A comma after a long enough clause (>=20 chars) is also a break point, so a single long spoken
 * sentence starts playing at its first clause instead of waiting for the whole reply to finish.
 */
export function takeSentences(text: string, from: number, final = false): { sentences: string[]; next: number } {
  const sentences: string[] = [];
  let start = from;
  for (let i = from; i < text.length; i++) {
    const c = text[i];
    const nextChar = text[i + 1];
    const endsSentence = (c === '.' || c === '!' || c === '?') && (nextChar === undefined ? final : /\s/.test(nextChar));
    const endsClause = c === ',' && nextChar !== undefined && /\s/.test(nextChar) && i - start >= 20;
    if (endsSentence || endsClause || c === '\n') {
      const s = speakable(text.slice(start, i + 1));
      if (s.length > 1) sentences.push(s);
      start = i + 1;
    }
  }
  if (final && start < text.length) {
    const s = speakable(text.slice(start));
    if (s.length > 1) sentences.push(s);
    start = text.length;
  }
  return { sentences, next: start };
}

/** 0.05 s of silence as a WAV data URL (used to unlock audio playback on phones). */
function silentWav(): string {
  const samples = 800; // 50 ms at 16 kHz, 8-bit
  const buf = new Uint8Array(44 + samples);
  const v = new DataView(buf.buffer);
  const str = (o: number, t: string) => [...t].forEach((ch, i) => v.setUint8(o + i, ch.charCodeAt(0)));
  str(0, 'RIFF'); v.setUint32(4, 36 + samples, true); str(8, 'WAVE'); str(12, 'fmt ');
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, 16000, true); v.setUint32(28, 16000, true); v.setUint16(32, 1, true); v.setUint16(34, 8, true);
  str(36, 'data'); v.setUint32(40, samples, true); buf.fill(128, 44);
  return `data:audio/wav;base64,${btoa(String.fromCharCode(...buf))}`;
}

/** Speaks reply sentences in order; `stop()` cuts off immediately (used when the owner interrupts). */
export class SpeechQueue {
  private queue: { text: string; audio?: Promise<string | null> }[] = [];
  private playing = false;
  private audioEl: HTMLAudioElement | null = null;
  private aborts = new Set<AbortController>();
  private generation = 0;

  constructor(
    private useOpenAI: boolean,
    private onSpeaking: (speaking: boolean) => void,
  ) {}

  /** Call from a tap so mobile browsers allow later playback. */
  unlock() {
    if (!this.audioEl) this.audioEl = new Audio();
    this.audioEl.src = silentWav();
    void this.audioEl.play().catch(() => {});
    if ('speechSynthesis' in window) window.speechSynthesis.getVoices();
  }

  say(text: string) {
    const item: { text: string; audio?: Promise<string | null> } = { text };
    if (this.useOpenAI) item.audio = this.fetchAudio(text); // start synthesising right away
    this.queue.push(item);
    void this.pump();
  }

  stop() {
    this.generation++;
    this.queue = [];
    this.aborts.forEach((a) => a.abort());
    this.aborts.clear();
    if (this.audioEl) {
      this.audioEl.pause();
      this.audioEl.removeAttribute('src');
    }
    if ('speechSynthesis' in window) window.speechSynthesis.cancel();
    if (this.playing) {
      this.playing = false;
      this.onSpeaking(false);
    }
  }

  private async fetchAudio(text: string): Promise<string | null> {
    const ac = new AbortController();
    this.aborts.add(ac);
    try {
      const r = await fetch('/api/voice/speak', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text }),
        signal: ac.signal,
      });
      if (!r.ok) return null;
      return URL.createObjectURL(await r.blob());
    } catch {
      return null;
    } finally {
      this.aborts.delete(ac);
    }
  }

  private async pump() {
    if (this.playing) return;
    const gen = this.generation;
    const item = this.queue.shift();
    if (!item) return;
    this.playing = true;
    this.onSpeaking(true);
    const url = item.audio ? await item.audio : null;
    if (gen !== this.generation) return; // interrupted while waiting
    await (url ? this.playUrl(url) : this.speakBrowser(item.text));
    if (url) URL.revokeObjectURL(url);
    if (gen !== this.generation) return;
    this.playing = false;
    if (this.queue.length) void this.pump();
    else this.onSpeaking(false);
  }

  private playUrl(url: string) {
    return new Promise<void>((resolve) => {
      if (!this.audioEl) this.audioEl = new Audio();
      const el = this.audioEl;
      el.onended = el.onerror = el.onpause = () => resolve();
      el.src = url;
      el.play().catch(() => resolve());
    });
  }

  private speakBrowser(text: string) {
    return new Promise<void>((resolve) => {
      if (!('speechSynthesis' in window)) return resolve();
      const u = new SpeechSynthesisUtterance(text);
      const voices = window.speechSynthesis.getVoices().filter((v) => v.lang.toLowerCase().startsWith('en'));
      u.voice = voices.find((v) => /natural|premium|enhanced|google/i.test(v.name)) ?? voices[0] ?? null;
      u.lang = 'en-US';
      u.rate = 1.05;
      u.onend = u.onerror = () => resolve();
      window.speechSynthesis.speak(u);
    });
  }
}
