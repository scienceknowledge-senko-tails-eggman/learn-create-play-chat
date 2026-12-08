import { t } from './i18n.js';
const examples = [
  {
    pattern: /\b(tomorrow|pack|packing)\b/i,
    step: 'Put one thing you’ll need by the door or next to your bag.',
    question: 'What’s one thing you need to be ready for?',
  },
  {
    pattern: /\b(email|e-mail|reply|message)\b/i,
    step: 'Open the message and jot down one thing you want the other person to know.',
    question: 'What’s the main thing you want the other person to know?',
  },
  {
    pattern: /\b(clean|cleaning|tidy|tidying|room)\b/i,
    step: 'Pick up one item within reach and put it where it belongs.',
    question: 'What’s one small area you’d like to start with?',
  },
];

const generalReply = {
  step: 'Write down one small action you could take toward the task in the next two minutes.',
  question: 'Which part of the task feels hardest to start?',
};

const form = document.querySelector('#task-form');
const task = document.querySelector('#task');
const replyMode = document.querySelector('#reply-mode');
const replyText = document.querySelector('#reply-text');
let submittedTask = '';

function showReply() {
  const mode = new FormData(form).get('mode');
  const askingQuestion = mode === 'question';

  if (!submittedTask) {
    replyMode.hidden = true;
    replyText.textContent = askingQuestion
      ? t('Describe a task to get one question that helps you think it through.')
      : t('Describe a task to get a small action you can try.');
    return;
  }

  const sample = examples.find(({ pattern }) => pattern.test(submittedTask)) ?? generalReply;
  replyMode.textContent = askingQuestion ? t('Clarifying question') : t('Suggested first step');
  replyMode.hidden = false;
  replyText.textContent = t(sample[mode]);
}

form.addEventListener('submit', (event) => {
  event.preventDefault();
  const description = task.value.trim();

  if (!description) {
    task.setCustomValidity(t('Enter a short description of the task.'));
    task.reportValidity();
    return;
  }

  submittedTask = description;
  showReply();
});

function resetReply() {
  task.setCustomValidity('');
  if (submittedTask && task.value.trim() !== submittedTask) {
    submittedTask = '';
    showReply();
  }
}

task.addEventListener('input', resetReply);

form.querySelectorAll('input[name="mode"]').forEach((mode) => {
  mode.addEventListener('change', showReply);
});

form.querySelectorAll('[data-example]').forEach((button) => {
  button.addEventListener('click', () => {
    task.value = button.dataset.example;
    resetReply();
    task.focus();
  });
});
