/*
 * Learn Pillar — Speak and write practice
 * What it does: Lets people read, listen to, record and write one phrase at a time.
 * Branch: pillar/learn (merges to main)
 * Connects to: ./languages.js, ./say-aloud.js, ../shared/media-url.js, ../shared/file-download.js
 */
import { appLanguage, direction, t } from './i18n.js';
import { downloadLink } from './file-download.js';
import { hasPracticeAudio, practiceAudioPath } from './media-url.js';
import { choiceRow, makeButton, makeElement, makePicture, moveFocusTo } from './page-parts.js';
import { sayAloud } from './say-aloud.js';

const MODES = [['read', 'Read'], ['listen', 'Listen'], ['speak', 'Speak'], ['write', 'Write']];
const LONGEST_RECORDING_MS = 20000;

// Goes up each time the page shows something new, so a late microphone answer is ignored.
let generation = 0;
let recording;
let recordingStream;
let recordingURL;
let recordingTimer;
let mode = 'read';
let report = () => {};

/* Stops the microphone and forgets the last recording. */
export function clearRecording() {
  generation += 1;
  if (recording?.state === 'recording') recording.stop();
  recordingStream?.getTracks().forEach((track) => track.stop());
  clearTimeout(recordingTimer);
  if (recordingURL) URL.revokeObjectURL(recordingURL);
  recording = null;
  recordingStream = null;
  recordingURL = null;
}

function audioPlayer(label) {
  const player = makeElement('audio', undefined, 'practice-audio');
  player.controls = true;
  player.preload = 'metadata';
  player.setAttribute('aria-label', label);
  return player;
}

/* The record button, and the player for listening back. */
function speak() {
  const panel = makeElement('div', undefined, 'tool-actions');
  const turn = generation;
  const recordButton = makeButton(t('Record yourself'), async () => {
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
      recordingTimer = setTimeout(() => { if (recording?.state === 'recording') recording.stop(); }, LONGEST_RECORDING_MS);
    } catch {
      stream?.getTracks().forEach((track) => track.stop());
      report(t('The microphone is unavailable. Check browser permissions.'), true);
    } finally {
      recordButton.disabled = false;
    }
  }, 'tool-button');
  panel.append(recordButton);
  return panel;
}

/* Leaves out capitals, punctuation and spaces that do not change the meaning. */
export function comparable(value, language, locale) {
  let normalized = value.normalize('NFKC').toLocaleLowerCase(locale)
    // Every punctuation mark and symbol.
    .replace(/[\p{P}\p{S}]/gu, '').replace(/\s+/g, ' ').trim();
  // Arabic: the stretching line and the small vowel marks are optional in writing.
  if (language === 'ar') normalized = normalized.replace(/\u0640|[\u064b-\u065f]|\u0670/g, '');
  if (language === 'zh') normalized = normalized.replace(/ /g, '');
  return normalized;
}

/* Shows the practice for every phrase in one word set. */
export function showPhrasePractice(root, { course, language, wordSet, onReport }) {
  report = onReport;
  const { locale, words } = course.languages[language];
  let position = 0;

  function phraseNode(text) {
    const phrase = makeElement('p', text, 'practice-phrase');
    phrase.lang = locale;
    phrase.dir = direction(language);
    return phrase;
  }
  function revealButton(label, node) {
    node.hidden = true;
    const reveal = makeButton(label, () => {
      node.hidden = false;
      reveal.hidden = true;
      moveFocusTo(node);
    }, 'tool-button');
    return reveal;
  }
  function soundExample(word) {
    const actions = makeElement('div', undefined, 'tool-actions');
    if (hasPracticeAudio(language, word.id)) {
      const url = practiceAudioPath(language, word.id);
      const example = audioPlayer(t('Pronunciation example'));
      example.src = url;
      actions.append(downloadLink(url, t('Download audio')));
      return [example, actions];
    }
    const hear = makeButton('', async () => {
      const spoken = await sayAloud(language, locale, word.id, words[word.id].text);
      const name = new Intl.DisplayNames(appLanguage, { type: 'language' }).of(language);
      report(spoken ? '' : t('This device has no voice for {language}. You can add one in the device settings.', { language: name }), !spoken);
    }, 'tool-button hear-button');
    hear.append(makePicture('🔊'), makeElement('span', t('Hear it')));
    actions.append(hear);
    return [actions];
  }
  function writing(entry, meaning) {
    const form = makeElement('form', undefined, 'practice-write');
    const name = new Intl.DisplayNames(appLanguage, { type: 'language' }).of(language);
    const label = makeElement('label', t('Translate into {language}: {meaning}', { language: name, meaning }));
    label.htmlFor = 'writing-answer';
    const answer = makeElement('textarea');
    answer.id = 'writing-answer';
    answer.lang = locale;
    answer.dir = direction(language);
    answer.rows = 2;
    answer.required = true;
    const compare = makeElement('button', t('Compare with example'), 'primary');
    compare.type = 'submit';
    const sample = phraseNode(entry.text);
    sample.hidden = true;
    form.append(label, answer, compare, sample);
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      sample.hidden = false;
      const matches = comparable(answer.value, language, locale) === comparable(entry.text, language, locale);
      report(matches ? t('You matched the model phrase.') : t('Compare your writing with the model phrase below.'));
    });
    return form;
  }

  const modeButtons = choiceRow(t('Practice mode'), MODES.map(([id, label]) => ({ id, label: t(label) })), (id) => {
    mode = id;
    render();
  });
  modeButtons.row.id = 'practice-modes';
  const content = makeElement('div');
  const previous = makeButton(t('Previous phrase'), () => { position -= 1; render(); }, 'tool-button');
  const next = makeButton(t('Next phrase'), () => { position += 1; render(); }, 'tool-button');
  const moves = makeElement('div', undefined, 'tool-actions');
  moves.append(previous, next);

  function render() {
    clearRecording();
    report('');
    modeButtons.show(mode);
    const word = wordSet.words[position];
    const entry = words[word.id];
    const meaning = course.languages[appLanguage].words[word.id].text;
    const parts = [makeElement('p', t('Phrase {n} of {total}', { n: position + 1, total: wordSet.words.length }), 'learn-count')];
    if (mode === 'write') {
      parts.push(writing(entry, meaning));
    } else {
      const phrase = phraseNode(entry.text);
      if (mode === 'listen') parts.push(revealButton(t('Show the phrase'), phrase));
      parts.push(phrase);
      if (mode !== 'listen' && entry.pronunciation) parts.push(makeElement('p', entry.pronunciation, 'word-sound'));
      const translation = makeElement('p', meaning, 'word-meaning');
      parts.push(revealButton(t('Show meaning'), translation), translation);
      if (mode !== 'read') parts.push(...soundExample(word));
      if (mode === 'speak') parts.push(speak());
    }
    content.replaceChildren(...parts);
    previous.disabled = position === 0;
    next.disabled = position + 1 === wordSet.words.length;
  }
  const privacy = makeElement('p', t('Your recording stays in this tab.'), 'learn-note');
  root.replaceChildren(modeButtons.row, content, moves, privacy);
  render();
}
