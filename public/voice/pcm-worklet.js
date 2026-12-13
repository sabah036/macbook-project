// Turns microphone audio (usually 44.1/48 kHz float) into 16 kHz 16-bit mono PCM
// in ~100 ms chunks, the format the live speech stream expects.
class PcmDownsampler extends AudioWorkletProcessor {
  constructor() {
    super();
    this.ratio = sampleRate / 16000;
    this.pos = 0; // fractional read position carried between blocks
    this.out = new Int16Array(1600);
    this.n = 0;
  }

  process(inputs) {
    const input = inputs[0] && inputs[0][0];
    if (!input) return true;
    // Average the source samples that fall into each 16 kHz output sample (simple low-pass + decimate)
    let pos = this.pos;
    while (pos < input.length) {
      const start = Math.floor(pos);
      const end = Math.min(input.length, Math.floor(pos + this.ratio));
      let sum = 0;
      let count = 0;
      for (let i = start; i < end; i++) {
        sum += input[i];
        count++;
      }
      const s = Math.max(-1, Math.min(1, count ? sum / count : input[start] || 0));
      this.out[this.n++] = s < 0 ? s * 0x8000 : s * 0x7fff;
      if (this.n === this.out.length) {
        this.port.postMessage(this.out.buffer.slice(0));
        this.n = 0;
      }
      pos += this.ratio;
    }
    this.pos = pos - input.length;
    return true;
  }
}

registerProcessor('pcm-downsampler', PcmDownsampler);
