import { t } from './i18n.js';
import { createHelperAi } from './helper-ai.js';

const form = document.querySelector('#task-form');
const task = document.querySelector('#task');
const button = form.querySelector('button[type="submit"]');
const replyMode = document.querySelector('#reply-mode');
const replyProvider = document.querySelector('#reply-provider');
const replyText = document.querySelector('#reply-text');
const reply = createHelperAi(document.querySelector('#ai-provider'));
let version = 0;

function currentMode() {
  return new FormData(form).get('mode');
}

function resetReply() {
  version += 1;
  replyMode.hidden = true;
  replyProvider.textContent = t('AI task helper');
  replyText.textContent = currentMode() === 'question'
    ? t('Describe a task to get one question that helps you think it through.')
    : t('Describe a task to get a small action you can try.');
}

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  const description = task.value.trim();
  if (!description || button.disabled) {
    if (!description) {
      task.setCustomValidity(t('Enter a short description of the task.'));
      task.reportValidity();
    }
    return;
  }
  const mode = currentMode();
  const activeVersion = ++version;
  button.disabled = true;
  replyMode.hidden = true;
  replyProvider.textContent = t('AI task helper');
  replyText.textContent = t('Getting an AI reply…');
  try {
    const result = await reply(description, mode);
    if (version !== activeVersion) return;
    replyMode.textContent = t(mode === 'question' ? 'Clarifying question' : 'Suggested first step');
    replyMode.hidden = false;
    replyProvider.textContent = t(result.provider);
    replyText.textContent = result.reply;
  } catch (error) {
    if (version === activeVersion) replyText.textContent = t(error.message);
  } finally {
    button.disabled = false;
  }
});

task.addEventListener('input', () => {
  task.setCustomValidity('');
  resetReply();
});
form.querySelectorAll('input[name="mode"]').forEach((mode) => {
  mode.addEventListener('change', resetReply);
});
form.querySelectorAll('[data-example]').forEach((example) => {
  example.addEventListener('click', () => {
    task.value = t(example.dataset.example);
    task.setCustomValidity('');
    resetReply();
    task.focus();
  });
});
