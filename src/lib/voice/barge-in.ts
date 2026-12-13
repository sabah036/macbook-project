/**
 * Decides whether the owner really interrupted the agent, or a short noise (a cough, a tap, a
 * door, the speaker's own echo) only made Deepgram report "UserStartedSpeaking".
 *
 * When that event arrives while the agent is talking, the caller turns the reply down (ducks it)
 * and calls `start()`. The gate then watches the microphone level:
 *  - about 250 ms of voiced audio within the window → real speech: 'stop' (cut the reply);
 *  - the window ends without that → it was noise: 'resume' (bring the volume back).
 * A user transcript arriving (ConversationText) also confirms it. Pure logic, no audio APIs.
 */
export interface BargeInOptions {
  /** How much voiced audio counts as real speech (ms) */
  voicedMs?: number;
  /** How long to wait for that before deciding it was noise (ms) */
  windowMs?: number;
  /** Speech must be this many times louder than the background level */
  floorRatio?: number;
  /** ...and at least this loud (RMS, 0..1), so a silent room doesn't make every sound "speech" */
  minRms?: number;
}

export type BargeDecision = 'none' | 'stop' | 'resume';

export class BargeInGate {
  private readonly voicedNeeded: number;
  private readonly windowMs: number;
  private readonly floorRatio: number;
  private readonly minRms: number;
  private floor = 0.01; // running background level (RMS)
  private active = false;
  private startedAt = 0;
  private voiced = 0;

  constructor(o: BargeInOptions = {}) {
    this.voicedNeeded = o.voicedMs ?? 250;
    this.windowMs = o.windowMs ?? 1000;
    this.floorRatio = o.floorRatio ?? 2.5;
    this.minRms = o.minRms ?? 0.015;
  }

  get pending() {
    return this.active;
  }

  get noiseFloor() {
    return this.floor;
  }

  /** "UserStartedSpeaking" arrived while the agent was talking */
  start(now: number) {
    this.active = true;
    this.startedAt = now;
    this.voiced = 0;
  }

  /** Something else proved the owner spoke (their transcript arrived) */
  confirm(): BargeDecision {
    if (!this.active) return 'none';
    this.active = false;
    return 'stop';
  }

  /** Forget a pending check, e.g. when the call ends */
  reset() {
    this.active = false;
  }

  /** Feed every microphone chunk: its RMS level (0..1) and length in ms */
  addChunk(rms: number, ms: number, now: number): BargeDecision {
    const threshold = Math.max(this.floor * this.floorRatio, this.minRms);
    const voiced = rms >= threshold;
    // Background level: follows quiet audio quickly, and rises only slowly during loud audio, so a
    // fan or traffic becomes "background" within seconds while a few words of speech barely move it.
    this.floor += (rms - this.floor) * (voiced ? 0.01 : 0.1);
    if (!this.active) return 'none';
    if (voiced) this.voiced += ms;
    if (this.voiced >= this.voicedNeeded) {
      this.active = false;
      return 'stop';
    }
    return this.tick(now);
  }

  /** Call on a timer too, so the volume comes back even if the mic stops sending */
  tick(now: number): BargeDecision {
    if (this.active && now - this.startedAt >= this.windowMs) {
      this.active = false;
      return 'resume';
    }
    return 'none';
  }
}

/** RMS level (0..1) of 16-bit PCM */
export function pcmRms(pcm: Int16Array): number {
  if (!pcm.length) return 0;
  let sum = 0;
  for (let i = 0; i < pcm.length; i++) {
    const v = pcm[i] / 0x8000;
    sum += v * v;
  }
  return Math.sqrt(sum / pcm.length);
}

/** The agent's reply talks about a Confirm card (so one should exist for this turn) */
export function claimsCard(text: string): boolean {
  return /\b(the|a) card\b|\btap confirm\b/i.test(text);
}

/** Sent as a hidden user turn when the agent mentioned a card that was never created */
export const NO_CARD_NUDGE =
  '[App] No confirmation card was created: you did not call the tool. Call it now with all the details the owner gave, then say the card is on screen.';
