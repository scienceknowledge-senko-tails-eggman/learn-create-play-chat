/*
 * Chat Pillar — Microphone sound
 * What it does: Cuts microphone sound into short pieces of the same length, ready to send for captions.
 * Branch: pillar/chat (merges to main)
 * Connects to: ./voice.js, community/captions.py
 */
class VoiceCapture extends AudioWorkletProcessor {
  constructor() {
    super();
    this.frame = new ArrayBuffer(3200);
    this.samples = new DataView(this.frame);
    this.position = 0;
    this.phase = 0;
    this.sum = 0;
    this.count = 0;
  }

  process(inputs) {
    const input = inputs[0]?.[0] ?? [];
    for (const sample of input) {
      this.sum += sample;
      this.count += 1;
      this.phase += 16000;
      if (this.phase < sampleRate) continue;
      this.phase -= sampleRate;
      const clamped = Math.max(-1, Math.min(1, this.sum / this.count));
      this.sum = 0;
      this.count = 0;
      this.samples.setInt16(this.position, clamped * 32767, true);
      this.position += 2;
      if (this.position === this.frame.byteLength) {
        this.port.postMessage(this.frame, [this.frame]);
        this.frame = new ArrayBuffer(3200);
        this.samples = new DataView(this.frame);
        this.position = 0;
      }
    }
    return true;
  }
}

registerProcessor('voice-capture', VoiceCapture);
