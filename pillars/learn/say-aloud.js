/*
 * Learn Pillar — Say it aloud
 * What it does: Speaks a word with a packaged recording, or with the voice built into the device.
 * Branch: pillar/learn (merges to main)
 * Connects to: ../shared/media-url.js, ./language-activities.js, ./phrase-practice.js
 */
import { hasPracticeAudio, practiceAudioPath } from './media-url.js';

// A little slower than normal speech, so new sounds are easier to catch.
const LEARNING_SPEED = 0.85;
let playing;

// "ar-SA" and "ar_EG" are both Arabic. Some Android voices use the line at the bottom.
const languageOf = (locale) => locale.toLowerCase().split(/[-_]/)[0];

export function findVoice(voices, locale) {
  const sameLanguage = voices.filter((voice) => languageOf(voice.lang) === languageOf(locale));
  const samePlace = sameLanguage.find((voice) => voice.lang.replace('_', '-').toLowerCase() === locale.toLowerCase());
  return samePlace || sameLanguage[0];
}

export function stopSpeaking() {
  playing?.pause();
  playing = undefined;
  window.speechSynthesis?.cancel();
}

/* Returns true when the sound started, and false when this device has no voice for the language. */
export async function sayAloud(language, locale, word, text) {
  stopSpeaking();
  if (hasPracticeAudio(language, word)) {
    const recording = new Audio(practiceAudioPath(language, word));
    playing = recording;
    try {
      await recording.play();
      return true;
    } catch {
      // A newer sound took over. Only a recording that is unavailable needs the device voice.
      if (playing !== recording) return true;
    }
  }
  const voice = window.speechSynthesis && findVoice(window.speechSynthesis.getVoices(), locale);
  if (!voice) return false;
  const speech = new SpeechSynthesisUtterance(text);
  speech.voice = voice;
  speech.lang = voice.lang;
  speech.rate = LEARNING_SPEED;
  window.speechSynthesis.speak(speech);
  return true;
}
// Browsers load their voices late, and only after someone asks for them.
window.speechSynthesis?.getVoices();
