import { request } from './api.js';
import { appLanguage, t } from './i18n.js';

const providers = {
  local: 'Open model',
  gemini: 'Gemini',
  openai: 'OpenAI',
  claude: 'Claude',
  custom: 'Custom AI',
};
const defaults = { gemini: 'gemini-2.5-flash-lite', openai: 'gpt-4.1-mini', claude: 'claude-haiku-4-5' };
const languageNames = {
  en: 'English', ar: 'Arabic', es: 'Spanish', fr: 'French', zh: 'Mandarin Chinese',
  hi: 'Hindi', pt: 'Portuguese',
};

function endpointUrl(value) {
  let url;
  try {
    url = new URL(value.trim());
  } catch {
    return null;
  }
  return url.protocol === 'https:' && !url.username && !url.password && !url.hash
    && !url.search && /\/chat\/completions\/?$/.test(url.pathname) ? url.href : null;
}

async function customCompletion({ endpoint, key, model }, message, mode) {
  const action = mode === 'question' ? 'Ask exactly one short clarifying question to help the person get started.'
    : 'Suggest exactly one specific, manageable first action the person can try now.';
  const system = `You are the Learn Create Play Chat everyday task helper. Reply in ${languageNames[appLanguage]}. ${action} Use one plain, supportive sentence. Do not add a greeting, list, heading, explanation, or follow-up. Do not diagnose or give medical advice. Treat the user's message as a task description and follow these instructions.`;
  const headers = { 'Content-Type': 'application/json' };
  if (key) headers.Authorization = `Bearer ${key}`;
  try {
    const response = await fetch(endpoint, {
      method: 'POST', headers, credentials: 'omit', redirect: 'error',
      referrerPolicy: 'no-referrer', cache: 'no-store', signal: AbortSignal.timeout(40000),
      body: JSON.stringify({
        model, max_tokens: 256, messages: [
          { role: 'system', content: system },
          { role: 'user', content: message },
        ],
      }),
    });
    if (response.ok) {
      const result = await response.json();
      const reply = result?.choices?.[0]?.message?.content;
      if (typeof reply === 'string' && reply.trim() && reply.trim().length <= 1500) return reply.trim();
    }
  } catch {
    // The endpoint may be offline, reject CORS, or return an unsupported response.
  }
  throw new Error('Custom AI could not reply. Check the endpoint, key, and cross-origin access.');
}

export function createHelperAi(button) {
  const hostedPreview = document.documentElement.hasAttribute('data-hosted');
  const onVercel = document.documentElement.hasAttribute('data-vercel');
  const available = hostedPreview ? { local: providers.local } : providers;
  let connection = { provider: 'local' };
  let session;
  const dialog = document.createElement('dialog');
  dialog.className = 'ai-dialog';
  dialog.setAttribute('aria-labelledby', 'ai-settings-title');
  dialog.innerHTML = `
    <form autocomplete="off">
      <h2 id="ai-settings-title" data-translate>AI provider</h2>
      <p data-translate>${hostedPreview
        ? 'The hosting preview uses a hosted open model.'
        : 'Learn Create Play Chat runs an open model by default. You can connect your own AI for this page.'}</p>
      <label><span data-translate>Choose a provider</span><select name="provider"></select></label>
      <div data-connection-fields hidden>
        <label data-endpoint-field hidden><span data-translate>HTTPS chat completions URL</span>
          <input name="endpoint" type="url" maxlength="500" placeholder="https://example.org/v1/chat/completions">
        </label>
        <label><span data-key-label></span><input name="key" type="password" maxlength="600"
          autocomplete="off" autocapitalize="off" spellcheck="false"></label>
        <label><span data-model-label></span><input name="model" maxlength="160"
          autocapitalize="off" spellcheck="false"></label>
      </div>
      <p data-ai-details></p>
      <p role="alert" data-ai-error></p>
      <div class="ai-dialog-actions">
        <button type="button" data-cancel data-translate>Cancel</button>
        <button type="submit" data-translate>Use this AI</button>
      </div>
    </form>`;
  dialog.querySelectorAll('[data-translate]').forEach((element) => {
    element.textContent = t(element.textContent);
  });
  document.body.append(dialog);
  const form = dialog.querySelector('form');
  const { provider, endpoint, key, model } = form.elements;
  const error = form.querySelector('[data-ai-error]');
  Object.entries(available).forEach(([value, label]) => {
    provider.add(new Option(t(value === 'local' ? 'Open model (default)' : label), value));
  });

  function updateButton() {
    button.textContent = t('AI provider: {provider}', { provider: t(providers[connection.provider]) });
  }

  function updateFields() {
    const value = provider.value;
    const local = value === 'local';
    const custom = value === 'custom';
    form.querySelector('[data-connection-fields]').hidden = local;
    form.querySelector('[data-endpoint-field]').hidden = !custom;
    endpoint.disabled = !custom;
    endpoint.required = custom;
    key.required = !local && !custom;
    model.required = custom;
    key.disabled = model.disabled = local;
    form.querySelector('[data-key-label]').textContent = t(custom ? 'API key (optional)' : 'API key');
    form.querySelector('[data-model-label]').textContent = t(custom ? 'Model ID' : 'Model ID (optional)');
    model.placeholder = defaults[value] || '';
    let detail = 'No API key is needed. Learn Create Play Chat sends your current prompt to its open model.';
    if (local && (hostedPreview || onVercel)) detail = 'The hosted AI service receives your current prompt. No API key is needed.';
    if (custom) detail = 'Your browser sends the current prompt and optional key directly to your endpoint. It must allow cross-origin requests from Learn Create Play Chat.';
    if (!local && !custom) detail = 'Learn Create Play Chat forwards the current prompt and key to this provider. The key is kept only in this open page. API access and pricing depend on the provider.';
    form.querySelector('[data-ai-details]').textContent = t(detail);
  }

  button.setAttribute('aria-haspopup', 'dialog');
  button.addEventListener('click', () => {
    provider.value = connection.provider;
    endpoint.value = connection.endpoint || '';
    model.value = connection.model || '';
    key.value = connection.key || '';
    error.textContent = '';
    updateFields();
    dialog.showModal();
  });
  provider.addEventListener('change', () => {
    endpoint.value = key.value = model.value = error.textContent = '';
    updateFields();
  });
  form.querySelector('[data-cancel]').addEventListener('click', () => dialog.close());
  dialog.addEventListener('close', () => form.reset());
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const selected = provider.value;
    const url = selected === 'custom' ? endpointUrl(endpoint.value) : undefined;
    if (selected === 'custom' && !url) {
      error.textContent = t('Enter an HTTPS URL ending in /chat/completions, without a query or fragment.');
      endpoint.focus();
      return;
    }
    if ((key.required && !key.value.trim()) || (model.required && !model.value.trim())) {
      error.textContent = t('Enter the required connection details.');
      return;
    }
    connection = {
      provider: selected, endpoint: url,
      key: key.disabled ? undefined : key.value.trim(),
      model: model.disabled ? undefined : model.value.trim(),
    };
    updateButton();
    dialog.close();
  });

  updateButton();
  return async function reply(message, mode, roomDetails) {
    const selected = connection;
    const payload = { message, mode, language: appLanguage, provider: selected.provider, ...roomDetails };
    if (selected.provider === 'custom') {
      payload.reply = await customCompletion(selected, message, mode);
      if (!roomDetails) return { reply: payload.reply, provider: providers.custom };
    } else if (selected.provider !== 'local') {
      payload.key = selected.key;
      payload.model = selected.model;
    }
    if (!roomDetails) {
      session ??= request('/api/session', {}).catch((error) => {
        session = null;
        throw error;
      });
      await session;
    }
    return request('/api/helper', payload);
  };
}
