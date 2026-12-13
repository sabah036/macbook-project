import { describe, expect, it } from 'vitest';
import { BargeInGate, pcmRms } from './barge-in';

const QUIET = 0.005;
const SPEECH = 0.12;

/** Feed 100 ms chunks: returns the first decision that isn't 'none' */
function feed(gate: BargeInGate, levels: number[], t0 = 0) {
  let t = t0;
  for (const rms of levels) {
    t += 100;
    const d = gate.addChunk(rms, 100, t);
    if (d !== 'none') return { decision: d, at: t };
  }
  return { decision: 'none' as const, at: t };
}

describe('BargeInGate', () => {
  it('stops the reply when the owner keeps talking', () => {
    const g = new BargeInGate();
    feed(g, Array(20).fill(QUIET)); // learn a quiet room
    g.start(2000);
    expect(feed(g, [SPEECH, SPEECH, SPEECH, SPEECH], 2000)).toEqual({ decision: 'stop', at: 2300 });
  });

  it('resumes after a short noise (one loud chunk, then quiet)', () => {
    const g = new BargeInGate();
    feed(g, Array(20).fill(QUIET));
    g.start(2000);
    const r = feed(g, [0.3, QUIET, QUIET, QUIET, QUIET, QUIET, QUIET, QUIET, QUIET, QUIET, QUIET], 2000);
    expect(r).toEqual({ decision: 'resume', at: 3000 });
  });

  it('resumes on the timer even if no audio arrives', () => {
    const g = new BargeInGate();
    g.start(0);
    expect(g.tick(500)).toBe('none');
    expect(g.tick(1000)).toBe('resume');
    expect(g.pending).toBe(false);
  });

  it('treats a steady noisy room as background, not speech', () => {
    const g = new BargeInGate();
    feed(g, Array(80).fill(0.04)); // fan or traffic
    g.start(10_000);
    expect(feed(g, Array(10).fill(0.045), 10_000).decision).toBe('resume');
  });

  it('a transcript confirms the interruption', () => {
    const g = new BargeInGate();
    g.start(0);
    expect(g.confirm()).toBe('stop');
    expect(g.confirm()).toBe('none');
  });

  it('does nothing unless a check was started', () => {
    const g = new BargeInGate();
    expect(feed(g, Array(10).fill(SPEECH)).decision).toBe('none');
  });
});

describe('pcmRms', () => {
  it('measures 16-bit audio', () => {
    expect(pcmRms(new Int16Array(0))).toBe(0);
    expect(pcmRms(new Int16Array([0x4000, -0x4000]))).toBeCloseTo(0.5, 5);
  });
});

describe('claimsCard', () => {
  it('spots replies that point at a Confirm card', async () => {
    const { claimsCard } = await import('./barge-in');
    expect(claimsCard('Check the card on screen and tap Confirm.')).toBe(true);
    expect(claimsCard('Please tap Intake then Sealed MacBook to see the card')).toBe(true);
    expect(claimsCard('We have 58 brand-new MacBooks for sale.')).toBe(false);
    expect(claimsCard('Which colour, Space Black or Silver?')).toBe(false);
  });
});
