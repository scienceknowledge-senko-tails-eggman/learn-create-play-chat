/*
 * Shared Core — Safe sound and file addresses
 * What it does: Makes sure sounds and downloads come only from this site.
 * Branch: main
 * Connects to: ../explore/say-aloud.js, ../explore/phrase-practice.js, ./file-download.js
 */
// Downloads and practice audio use packaged assets or locally created blobs.
export function localMediaURL(value, base = location.href) {
  const url = new URL(value, base);
  if (!['https:', 'http:', 'blob:'].includes(url.protocol) ||
      url.origin === 'null' || url.origin !== new URL(base).origin) {
    throw new TypeError('Expected a same-origin media URL');
  }
  return url.href;
}

// Select packaged files by key. Neither the picker nor the lesson data supplies a URL.
const practiceFiles = new Map();
for (const language of ['en', 'ar', 'es', 'fr', 'zh', 'hi', 'pt']) {
  const files = new Map();
  for (const phrase of ['hello', 'thanks', 'repeat', 'slow', 'help', 'understand']) {
    files.set(phrase, new URL(`./media/practice/${language}-${phrase}.mp3`, import.meta.url).href);
  }
  practiceFiles.set(language, files);
}

/* Only the first word set has recordings. Other words use the voice of the device. */
export function hasPracticeAudio(language, phrase) {
  return Boolean(practiceFiles.get(language)?.has(phrase));
}

export function practiceAudioPath(language, phrase) {
  const path = practiceFiles.get(language)?.get(phrase);
  if (!path) throw new TypeError('Unknown practice audio');
  return path;
}
