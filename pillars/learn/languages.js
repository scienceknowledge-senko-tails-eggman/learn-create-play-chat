/*
 * Learn Pillar — Language Phrase Practice
 * What it does: Plays spoken practice phrases in multiple languages with
 * direction support (LTR/RTL) and downloadable audio.
 * Branch: pillar/learn (merges to main)
 * Connects to: ./language-practice.json, ./media-url.js, ./i18n.js
 */

import { appLanguage, direction, t } from './i18n.js';
import { practiceAudioPath } from './media-url.js';
import { downloadLink } from './file-download.js';

const byId = (id) => document.getElementById(id);
const picker = byId('practice-language');
const content = byId('phrase-content');
const status = byId('practice-status');
const previous = byId('previous-phrase');
const next = byId('next-phrase');
const modes = document.querySelectorAll('[data-mode]');
const preferenceKey = 'one-step:practice-language';

let library;
let index = 0;
let mode = 'read';
let generation = 0;
let recording;
let recordingStream;
let recordingURL;
let recordingTimer;

function element(tag, label, className) {
  const node = document.createElement(tag);
  if (label !== undefined) node.textContent = label;
  if (className) node.className = className;
  return node;
}

function button(label, action) {
  const result = element('button', label, 'tool-button');
  result.type = 'button';
  result.addEventListener('click', action);
  return result;
}

function report(message, error = false) {
  status.textContent = message;
  status.toggleAttribute('data-error', error);
}

function clearAudio() {
  if (recording?.state === 'recording') recording.stop();
  recordingStream?.getTracks().forEach((track) => track.stop());
  clearTimeout(recordingTimer);
  if (recordingURL) URL.revokeObjectURL(recordingURL);
  recording = null;
  recordingStream = null;
  recordingURL = null;
}

function audioPlayer(label) {
  const player = element('audio', undefined, 'practice-audio');
  player.controls = true;
  player.preload = 'metadata';
  player.setAttribute('aria-label', label);
  return player;
}

function phraseNode(record, words) {
  const phrase = element('p', words, 'practice-phrase');
  phrase.lang = record.locale;
  phrase.dir = direction(picker.value);
  return phrase;
}

function revealable(text, actionLabel) {
  const group = element('div');
  const line = element('p', text);
  line.hidden = true;
  const reveal = button(actionLabel, () => {
    line.hidden = false;
    reveal.hidden = true;
    line.tabIndex = -1;
    line.focus({ preventScroll: true });
  });
  group.append(reveal, line);
  return group;
}

function speak() {
  const panel = element('div', undefined, 'tool-actions');
  const turn = generation;
  const recordButton = button(t('Record yourself'), async () => {
    if (recording?.state === 'recording') {
      recording.stop();
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) {
      report(t('Recording requires microphone support in a secure browser.'), true);
      return;
    }
    recordButton.disabled = true;
    let stream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
      if (generation !== turn) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      recording = new MediaRecorder(stream);
      recordingStream = stream;
      const parts = [];
      recording.addEventListener('dataavailable', (event) => {
        if (event.data.size) parts.push(event.data);
      });
      recording.addEventListener('stop', () => {
        stream.getTracks().forEach((track) => track.stop());
        clearTimeout(recordingTimer);
        if (generation !== turn) return;
        if (recordingURL) URL.revokeObjectURL(recordingURL);
        panel.querySelector('.practice-audio')?.remove();
        panel.querySelector('a[download]')?.remove();
        if (parts.length) {
          recordingURL = URL.createObjectURL(new Blob(parts, { type: parts[0].type }));
          const extension = { 'audio/mp4': 'm4a', 'audio/ogg': 'ogg' }[parts[0].type.split(';')[0]] || 'webm';
          const playback = audioPlayer(t('Your recording'));
          playback.src = recordingURL;
          panel.append(playback,
            downloadLink(recordingURL, t('Download recording'), 'recording.' + extension));
        }
        recordButton.textContent = t('Record yourself');
        report(t('Recording ready to play back.'));
      }, { once: true });
      recording.start();
      recordButton.textContent = t('Stop recording');
      report(t('Recording in this tab.'));
      recordingTimer = setTimeout(() => { if (recording?.state === 'recording') recording.stop(); }, 20000);
    } catch {
      stream?.getTracks().forEach((track) => track.stop());
      report(t('The microphone is unavailable. Check browser permissions.'), true);
    } finally {
      recordButton.disabled = false;
    }
  });
  panel.append(recordButton);
  return panel;
}

function comparable(value) {
  let normalized = value.normalize('NFKC').toLocaleLowerCase(library[picker.value].locale)
    .replace(/[\p{P}\p{S}]/gu, '').replace(/\s+/g, ' ').trim();
  if (picker.value === 'ar') normalized = normalized.replace(/\u0640|[\u064b-\u065f]|\u0670/g, '');
  if (picker.value === 'zh') normalized = normalized.replace(/ /g, '');
  return normalized;
}

function writing(record, meaning, words) {
  const form = element('form', undefined, 'practice-write');
  const language = new Intl.DisplayNames(appLanguage, { type: 'language' }).of(picker.value);
  const label = element('label', t('Translate into {language}: {meaning}', { language, meaning: t(meaning) }));
  label.htmlFor = 'writing-answer';
  const answer = element('textarea');
  answer.id = 'writing-answer';
  answer.lang = record.locale;
  answer.dir = direction(picker.value);
  answer.rows = 2;
  answer.required = true;
  const compare = element('button', t('Compare with example'), 'primary');
  compare.type = 'submit';
  const sample = phraseNode(record, words);
  sample.hidden = true;
  form.append(label, answer, compare, sample);
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    sample.hidden = false;
    report(comparable(answer.value) === comparable(words) ? t('You matched the model phrase.')
      : t('Compare your writing with the model phrase below.'));
  });
  return form;
}

function render() {
  generation += 1;
  clearAudio();
  report('');
  const record = library[picker.value];
  const [id, words, meaning, pronunciation] = record.phrases[index];
  content.replaceChildren(element('p', t('Phrase {n} of {total}', { n: index + 1, total: record.phrases.length })));
  if (mode === 'write') {
    content.append(writing(record, meaning, words));
  } else {
    if (mode === 'listen') {
      const hiddenPhrase = phraseNode(record, words);
      hiddenPhrase.hidden = true;
      content.append(button(t('Show the phrase'), (event) => {
        hiddenPhrase.hidden = false;
        event.currentTarget.hidden = true;
        hiddenPhrase.tabIndex = -1;
        hiddenPhrase.focus({ preventScroll: true });
      }), hiddenPhrase);
    } else {
      content.append(phraseNode(record, words));
      if (pronunciation) content.append(element('p', pronunciation));
    }
    content.append(revealable(t(meaning), t('Show meaning')));
    if (mode === 'listen' || mode === 'speak') {
      const example = audioPlayer(t('Pronunciation example'));
      const url = practiceAudioPath(picker.value, id);
      example.src = url;
      const downloads = element('div', undefined, 'tool-actions');
      downloads.append(downloadLink(url, t('Download audio')));
      content.append(example, downloads);
    }
    if (mode === 'speak') content.append(speak());
  }
  previous.disabled = index === 0;
  next.disabled = index + 1 === record.phrases.length;
}

for (const control of modes) {
  control.addEventListener('click', () => {
    if (!library || mode === control.dataset.mode) return;
    mode = control.dataset.mode;
    modes.forEach((option) => option.setAttribute('aria-pressed', String(option === control)));
    render();
  });
}

picker.addEventListener('change', () => {
  try { localStorage.setItem(preferenceKey, picker.value); } catch { /* Keep this tab's choice. */ }
  index = 0;
  render();
});
previous.addEventListener('click', () => { index -= 1; render(); });
next.addEventListener('click', () => { index += 1; render(); });
window.addEventListener('pagehide', () => { generation += 1; clearAudio(); });
window.addEventListener('pageshow', (event) => { if (event.persisted && library) render(); });

async function initialize() {
  try {
    const response = await fetch('./language-practice.json');
    if (!response.ok) throw new Error();
    library = await response.json();
    for (const [key, record] of Object.entries(library)) {
      const option = new Option(record.name, key);
      option.lang = record.locale;
      option.dir = direction(key);
      picker.add(option);
    }
    let saved;
    try { saved = localStorage.getItem(preferenceKey); } catch { /* Fall back to the app language. */ }
    picker.value = Object.hasOwn(library, saved) ? saved : appLanguage;
    picker.disabled = false;
    render();
  } catch {
    report(t('Language practice could not load. Refresh to try again.'), true);
  }
}
initialize().catch(console.error);
