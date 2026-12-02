/* Optional text assistant for the Tauri desktop build. */
(() => {
  'use strict';

  const invoke = window.__TAURI__?.core?.invoke;
  const exportButton = document.getElementById('exp');
  if (typeof invoke !== 'function' || !exportButton) return;

  const launcher = document.createElement('button');
  launcher.type = 'button';
  launcher.id = 'ai-launch';
  launcher.className = 'tb ai-launch';
  launcher.textContent = 'Помощник';
  launcher.title = 'ИИ-помощник для монтажа';
  launcher.setAttribute('aria-haspopup', 'dialog');
  launcher.setAttribute('aria-controls', 'ai-dialog');
  exportButton.before(launcher);

  const dialog = document.createElement('dialog');
  dialog.id = 'ai-dialog';
  dialog.className = 'ai-dialog';
  dialog.setAttribute('aria-labelledby', 'ai-title');
  dialog.innerHTML = `
    <header class="ai-heading">
      <h2 id="ai-title">ИИ-помощник</h2>
      <button type="button" class="ib ai-close" data-ai-close aria-label="Закрыть помощника">×</button>
    </header>
    <section class="ai-account" aria-label="Аккаунт OpenRouter">
      <div>
        <strong>OpenRouter</strong>
        <p data-ai-connection role="status"></p>
      </div>
      <button type="button" data-ai-account></button>
    </section>
    <p class="ai-hint">Используются лимиты твоего аккаунта. В OpenRouter отправляется только текст запроса, видео и проект остаются на устройстве.</p>
    <form class="ai-form">
      <label for="ai-mode">Что подготовить</label>
      <select id="ai-mode" name="mode">
        <option value="ideas">Идеи для монтажа</option>
        <option value="titles">Варианты названия</option>
        <option value="captions">Текст для субтитров</option>
      </select>
      <label for="ai-prompt">О чём ролик</label>
      <textarea id="ai-prompt" name="prompt" rows="4" maxlength="4000" required placeholder="Например, короткий ролик о поездке в горы в дождливый день"></textarea>
      <div class="ai-actions">
        <button type="submit" class="ai-submit">Получить идеи</button>
      </div>
      <p class="ai-message" data-ai-message role="status" hidden></p>
    </form>
    <section class="ai-result" data-ai-result aria-labelledby="ai-result-title" hidden>
      <header>
        <h3 id="ai-result-title">Результат</h3>
        <button type="button" data-ai-copy>Копировать</button>
      </header>
      <pre tabindex="0" data-ai-answer aria-labelledby="ai-result-title"></pre>
      <p class="ai-copy-status" data-ai-copy-status role="status"></p>
    </section>`;
  document.body.append(dialog);

  const accountButton = dialog.querySelector('[data-ai-account]');
  const accountStatus = dialog.querySelector('[data-ai-connection]');
  const form = dialog.querySelector('form');
  const mode = dialog.querySelector('#ai-mode');
  const prompt = dialog.querySelector('#ai-prompt');
  const submit = dialog.querySelector('[type="submit"]');
  const message = dialog.querySelector('[data-ai-message]');
  const result = dialog.querySelector('[data-ai-result]');
  const answer = dialog.querySelector('[data-ai-answer]');
  const copy = dialog.querySelector('[data-ai-copy]');
  const copyStatus = dialog.querySelector('[data-ai-copy-status]');

  const actions = {
    ideas: 'Получить идеи',
    titles: 'Предложить названия',
    captions: 'Написать субтитры',
  };
  const connectionStates = {
    checking: {label: 'Проверяем подключение…', button: 'Войти', pending: true},
    disconnected: {label: 'Требуется вход', button: 'Войти через браузер'},
    connecting: {label: 'Заверши вход в браузере', button: 'Отменить вход'},
    disconnecting: {label: 'Завершаем сеанс…', button: 'Выйти', pending: true},
    connected: {label: 'Вход выполнен', button: 'Выйти'},
  };
  let connection = 'checking';
  let accountRevision = 0;
  let suggestionRevision = 0;
  let suggesting = false;

  function render() {
    const state = connectionStates[connection];
    accountStatus.textContent = state.label;
    accountButton.textContent = state.button;
    accountButton.disabled = Boolean(state.pending);
    submit.disabled = connection !== 'connected' || suggesting || !prompt.value.trim();
    submit.textContent = suggesting ? 'Готовим ответ…' : actions[mode.value];
    form.setAttribute('aria-busy', String(suggesting));
  }

  function notify(text = '', error = false) {
    message.textContent = text;
    message.hidden = !text;
    message.classList.toggle('is-error', error);
  }

  function friendlyError(error, fallback) {
    // The desktop commands return plain, user-facing error strings.
    return typeof error === 'string' && error.trim() ? error.trim().slice(0, 280) : fallback;
  }

  async function refreshConnection() {
    const revision = ++accountRevision;
    try {
      const status = await invoke('ai_status');
      if (revision === accountRevision) connection = status.connected ? 'connected' : 'disconnected';
    } catch {
      if (revision === accountRevision) connection = 'disconnected';
    }
    render();
  }

  async function changeConnection() {
    const from = connection;
    const operations = {
      disconnected: ['ai_sign_in', 'connecting', 'Не удалось открыть вход. Попробуй ещё раз.'],
      connecting: ['ai_cancel_sign_in', 'checking', 'Не удалось отменить вход.'],
      connected: ['ai_sign_out', 'disconnecting', 'Не удалось завершить сеанс.'],
    };
    const operation = operations[from];
    if (!operation) return;

    const revision = ++accountRevision;
    const [command, pending, fallback] = operation;
    connection = pending;
    if (from === 'connected') {
      // Ignore an answer that arrives after the user chooses to disconnect.
      suggestionRevision++;
      suggesting = false;
    }
    notify();
    render();

    try {
      const status = await invoke(command);
      if (revision !== accountRevision) return;
      connection = status.connected ? 'connected' : 'disconnected';
      if (from === 'disconnected' && status.connected && dialog.open) prompt.focus();
    } catch (error) {
      if (revision !== accountRevision) return;
      connection = from === 'connected' ? 'connected' : 'disconnected';
      notify(friendlyError(error, fallback), true);
    } finally {
      if (revision === accountRevision) render();
    }
  }

  async function suggest(event) {
    event.preventDefault();
    const text = prompt.value.trim();
    if (connection !== 'connected' || suggesting || !text) return;

    const revision = ++suggestionRevision;
    suggesting = true;
    copyStatus.textContent = '';
    notify('Отправляем запрос…');
    render();
    try {
      const response = await invoke('ai_suggest', {prompt: text, mode: mode.value});
      if (revision !== suggestionRevision) return;
      if (typeof response !== 'string' || !response.trim()) {
        notify('Ответ пустой. Попробуй уточнить запрос.', true);
        return;
      }
      answer.textContent = response.trim();
      result.hidden = false;
      notify('Ответ готов.');
    } catch (error) {
      if (revision !== suggestionRevision) return;
      notify(friendlyError(error, 'Не удалось получить ответ. Попробуй ещё раз.'), true);
      if (connection === 'connected') await refreshConnection();
    } finally {
      if (revision === suggestionRevision) {
        suggesting = false;
        render();
      }
    }
  }

  async function copyAnswer() {
    if (!answer.textContent) return;
    try {
      await navigator.clipboard.writeText(answer.textContent);
      copyStatus.textContent = 'Текст скопирован.';
    } catch {
      const selection = window.getSelection();
      const range = document.createRange();
      range.selectNodeContents(answer);
      selection?.removeAllRanges();
      selection?.addRange(range);
      answer.focus();
      copyStatus.textContent = 'Текст выделен. Нажми Ctrl+C или ⌘C.';
    }
  }

  launcher.addEventListener('click', () => {
    if (dialog.open) return;
    dialog.showModal();
    if (connection !== 'connecting' && connection !== 'disconnecting') void refreshConnection();
  });
  dialog.querySelector('[data-ai-close]').addEventListener('click', () => dialog.close());
  dialog.addEventListener('close', () => launcher.focus());
  // Typing or pressing keys in the assistant must not edit the timeline.
  dialog.addEventListener('keydown', event => event.stopPropagation());
  accountButton.addEventListener('click', changeConnection);
  form.addEventListener('input', render);
  form.addEventListener('submit', suggest);
  copy.addEventListener('click', copyAnswer);
  render();
})();
