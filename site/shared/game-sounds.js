/*
 * Shared Core — Game sounds
 * What it does: Makes every sound effect on the site from simple tones, so there are no sound files to download.
 * Branch: main
 * Connects to: ./graphics-settings.js, ./game-feel.js, ../explore/learn-stage.js, ../home/world-map.js
 */
import { graphicsSettings } from './graphics-settings.js';

// Each note: start pitch, end pitch, start time, length in seconds, loudness, and tone shape.
const SOUNDS = {
  point: [[880, 990, 0, 0.05, 0.018, 'sine']],
  press: [[420, 640, 0, 0.09, 0.07, 'triangle'], [840, 1280, 0.012, 0.07, 0.025, 'square']],
  open: [[330, 660, 0, 0.16, 0.06, 'triangle'], [660, 990, 0.07, 0.16, 0.045, 'sine']],
  close: [[620, 300, 0, 0.16, 0.055, 'triangle']],
  on: [[523, 523, 0, 0.09, 0.05, 'triangle'], [784, 784, 0.08, 0.14, 0.05, 'triangle']],
  off: [[523, 523, 0, 0.09, 0.05, 'triangle'], [349, 349, 0.08, 0.14, 0.05, 'triangle']],
  slide: [[700, 740, 0, 0.03, 0.02, 'square']],
  travel: [[392, 392, 0, 0.1, 0.06, 'triangle'], [523, 523, 0.07, 0.1, 0.06, 'triangle'], [784, 1046, 0.14, 0.22, 0.06, 'triangle']],
  step: [[190, 120, 0, 0.05, 0.03, 'triangle']],
  star: [[988, 988, 0, 0.08, 0.045, 'square'], [1319, 1319, 0.07, 0.3, 0.045, 'square']],
  arrive: [[523, 523, 0, 0.14, 0.05, 'triangle'], [659, 659, 0.09, 0.14, 0.05, 'triangle'], [784, 784, 0.18, 0.3, 0.05, 'triangle']],
  good: [[659, 659, 0, 0.28, 0.07, 'sine'], [880, 880, 0.09, 0.28, 0.07, 'sine']],
  win: [[523, 523, 0, 0.28, 0.07, 'sine'], [659, 659, 0.09, 0.28, 0.07, 'sine'], [784, 784, 0.18, 0.28, 0.07, 'sine'], [1047, 1047, 0.27, 0.4, 0.07, 'sine']],
  try: [[262, 262, 0, 0.28, 0.07, 'triangle'], [233, 233, 0.09, 0.28, 0.07, 'triangle']],
  info: [[440, 440, 0, 0.28, 0.025, 'sine']],
  bell: [[988, 988, 0, 1.1, 0.07, 'sine'], [1318, 1318, 0.02, 1.1, 0.07, 'sine']],
};
const SILENCE = 0.0001;
// The loudness numbers above are heard as written when the volume slider is here.
const START_VOLUME = 60;

let soundRoom;

export function soundsAreOff() {
  return document.documentElement.hasAttribute('data-quiet-effects') || graphicsSettings().volume === 0;
}

/* Plays one sound. `side` is -1 for the left ear and 1 for the right ear. */
export function playSound(kind, side = 0) {
  if (soundsAreOff()) return;
  // Browsers keep sound blocked until the person has clicked or pressed a key.
  if (navigator.userActivation && !navigator.userActivation.hasBeenActive) return;
  try {
    soundRoom ||= new AudioContext();
    if (soundRoom.state === 'suspended') soundRoom.resume().catch(() => {});
    const louder = graphicsSettings().volume / START_VOLUME;
    for (const [from, to, wait, long, loud, shape] of SOUNDS[kind] || SOUNDS.info) {
      const start = soundRoom.currentTime + wait;
      const tone = soundRoom.createOscillator();
      const volume = soundRoom.createGain();
      const ears = soundRoom.createStereoPanner();
      tone.type = shape;
      tone.frequency.setValueAtTime(from, start);
      if (to !== from) tone.frequency.exponentialRampToValueAtTime(to, start + long);
      ears.pan.value = side;
      volume.gain.setValueAtTime(SILENCE, start);
      volume.gain.exponentialRampToValueAtTime(loud * louder, start + Math.min(0.015, long / 3));
      volume.gain.exponentialRampToValueAtTime(SILENCE, start + long);
      tone.connect(volume).connect(ears).connect(soundRoom.destination);
      tone.start(start);
      tone.stop(start + long + 0.02);
    }
  } catch {
    // Sound is a nice extra. The words on screen say the same thing.
  }
}
