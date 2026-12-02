/* Optional OpenRouter assistant for the Tauri desktop build. */
(() => {
  'use strict';

  const invoke = window.__TAURI__?.core?.invoke;
  const exportButton = document.getElementById('exp');
  if (typeof invoke !== 'function' || !exportButton) return;

  const aspectOptions = ['orig', '9:16', '16:9', '1:1', '4:5', '21:9'];
  const clipKinds = {
    video: 'видеоклип',
    audio: 'аудиоклип',
    image: 'изображение',
    comp: 'композиция',
    text: 'текст',
    effect: 'эффект',
    clip: 'клип',
  };
  const badPlan = 'Модель вернула недопустимый план. Уточни запрос и попробуй ещё раз.';
  const stalePlan = 'Монтаж изменился. Запроси новый план для текущего таймлайна.';
  const validTime = (time, maximum) => Number.isFinite(time) && time >= 0 && time <= maximum;

  function prepareEditorContext(context) {
    if (context?.busy) throw new Error('Дождись завершения текущей операции.');
    if (!context || typeof context.revision !== 'string' || !Array.isArray(context.clips) ||
        !Number.isFinite(context.duration) || context.duration <= 0 ||
        !Number.isFinite(context.fps) || context.fps <= 0 || !aspectOptions.includes(context.aspect)) {
      throw new Error('Не удалось прочитать текущий таймлайн.');
    }

    const {duration, fps, aspect} = context;
    const playhead = Number.isFinite(context.playhead) ? Math.min(duration, Math.max(0, context.playhead)) : 0;
    const aspects = aspectOptions.filter(value => !Array.isArray(context.aspects) || context.aspects.includes(value));
    const clips = new Map();
    const included = context.clips
      .filter(clip => typeof clip.id === 'string' && validTime(clip.start, duration) &&
        Number.isFinite(clip.duration) && clip.duration > 0)
      .map((clip, index) => ({clip, index}))
      .sort((a, b) => Number(Boolean(b.clip.selected)) - Number(Boolean(a.clip.selected)) ||
        Math.abs(a.clip.start - playhead) - Math.abs(b.clip.start - playhead))
      .slice(0, 32)
      .sort((a, b) => a.index - b.index)
      .map(({clip, index}) => {
        const id = `c${index + 1}`;
        const kind = Object.hasOwn(clipKinds, clip.kind) ? clip.kind : 'clip';
        const {start, duration: length, volumeEditable} = clip;
        const locked = Boolean(clip.locked);
        const volume = volumeEditable ?? ['video', 'audio', 'comp'].includes(kind);
        clips.set(id, {id: clip.id, start, duration: length, locked, volume, title: `${clipKinds[kind]} №${index + 1}`});
        return {id, start, duration: length, kind, locked, muted: Boolean(clip.muted), selected: Boolean(clip.selected), volume: Boolean(volume)};
      });
    const effects = (context.effects || [])
      .filter(effect => typeof effect.type === 'string' && /^[a-z0-9_-]{1,32}$/.test(effect.type) &&
        typeof effect.name === 'string' && effect.name.length <= 64)
      .slice(0, 64)
      .map(({type, name}) => ({type, name}));

    return {
      revision: context.revision,
      clips,
      effects: new Map(effects.map(({type, name}) => [type, name])),
      metadata: {duration, fps, playhead, aspect, aspects, clips: included, effects},
    };
  }

  function checkRevision(revision) {
    const context = window.miroEditor?.context();
    if (!context || context.busy || context.revision !== revision) throw new Error(stalePlan);
  }

  function exactKeys(value, required, optional = []) {
    return value && typeof value === 'object' && !Array.isArray(value) &&
      required.every(key => Object.hasOwn(value, key)) &&
      Object.keys(value).every(key => required.includes(key) || optional.includes(key));
  }

  function readEditorPlan(response, context) {
    let plan;
    if (response.length > 16000) throw new Error(badPlan);
    const fenced = /^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(response);
    try {
      plan = JSON.parse(fenced ? fenced[1] : response);
    } catch {
      throw new Error(badPlan);
    }
    if (!exactKeys(plan, ['actions']) || !Array.isArray(plan.actions) || plan.actions.length > 12) {
      throw new Error(badPlan);
    }

    const {duration, fps, aspects} = context.metadata;
    const frame = 1 / fps;
    const splitClips = new Set();
    const describeTime = time => `${Number(time.toFixed(3)).toLocaleString('ru-RU')} с`;
    return plan.actions.map(action => {
      const clip = context.clips.get(action?.clipId);
      switch (action?.type) {
        case 'set_aspect':
          if (exactKeys(action, ['type', 'aspect']) && aspects.includes(action.aspect)) {
            const name = action.aspect === 'orig' ? 'исходное' : action.aspect;
            return {action, description: `Установить соотношение сторон ${name}`};
          }
          break;
        case 'split':
          if (exactKeys(action, ['type', 'clipId', 'time']) && clip && !clip.locked &&
              !splitClips.has(clip.id) && validTime(action.time, duration) &&
              action.time >= clip.start + frame - 1e-6 && action.time <= clip.start + clip.duration - frame + 1e-6) {
            splitClips.add(clip.id);
            return {action: {...action, clipId: clip.id}, description: `Разрезать ${clip.title} на ${describeTime(action.time)}`};
          }
          break;
        case 'add_effect': {
          const name = context.effects.get(action.effect);
          if (exactKeys(action, ['type', 'effect', 'start', 'duration'], ['strength']) && name &&
              validTime(action.start, duration - frame + 1e-6) && Number.isFinite(action.duration) &&
              action.duration >= frame - 1e-6 && action.duration <= Math.min(30, duration - action.start) + 1e-6 &&
              (!Object.hasOwn(action, 'strength') || validTime(action.strength, 100))) {
            const strength = Object.hasOwn(action, 'strength') ? `, интенсивность ${action.strength} %` : '';
            return {action, description: `Добавить «${name}» с ${describeTime(action.start)} на ${describeTime(action.duration)}${strength}`};
          }
          break;
        }
        case 'set_volume':
          if (exactKeys(action, ['type', 'clipId', 'volume']) && clip?.volume && !clip.locked &&
              !splitClips.has(clip.id) && validTime(action.volume, 200)) {
            return {action: {...action, clipId: clip.id}, description: `Установить громкость (${clip.title}) на ${action.volume} %`};
          }
          break;
        case 'set_marker':
          if (exactKeys(action, ['type', 'time']) && validTime(action.time, duration)) {
            return {action, description: `Поставить маркер на ${describeTime(action.time)}`};
          }
          break;
      }
      throw new Error(badPlan);
    });
  }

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
    <p class="ai-hint" data-ai-hint></p>
    <form class="ai-form">
      <label for="ai-mode">Что подготовить</label>
      <select id="ai-mode" name="mode">
        <option value="ideas">Идеи для монтажа</option>
        <option value="titles">Варианты названия</option>
        <option value="captions">Текст для субтитров</option>
        <option value="edit">План монтажа</option>
      </select>
      <label for="ai-prompt" data-ai-prompt-label>О чём ролик</label>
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
        <button type="button" data-ai-apply hidden>Применить план</button>
      </header>
      <pre tabindex="0" data-ai-answer aria-labelledby="ai-result-title"></pre>
      <p class="ai-copy-status" data-ai-copy-status role="status"></p>
    </section>`;
  document.body.append(dialog);

  const accountButton = dialog.querySelector('[data-ai-account]');
  const accountStatus = dialog.querySelector('[data-ai-connection]');
  const hint = dialog.querySelector('[data-ai-hint]');
  const form = dialog.querySelector('form');
  const mode = dialog.querySelector('#ai-mode');
  const prompt = dialog.querySelector('#ai-prompt');
  const promptLabel = dialog.querySelector('[data-ai-prompt-label]');
  const submit = dialog.querySelector('[type="submit"]');
  const message = dialog.querySelector('[data-ai-message]');
  const result = dialog.querySelector('[data-ai-result]');
  const resultTitle = dialog.querySelector('#ai-result-title');
  const answer = dialog.querySelector('[data-ai-answer]');
  const copy = dialog.querySelector('[data-ai-copy]');
  const apply = dialog.querySelector('[data-ai-apply]');
  const copyStatus = dialog.querySelector('[data-ai-copy-status]');

  const actions = {
    ideas: 'Получить идеи',
    titles: 'Предложить названия',
    captions: 'Написать субтитры',
    edit: 'Предложить правки',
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
  let proposal = null;

  function render() {
    const state = connectionStates[connection];
    const editing = mode.value === 'edit';
    accountStatus.textContent = state.label;
    accountButton.textContent = state.button;
    accountButton.disabled = Boolean(state.pending);
    submit.disabled = connection !== 'connected' || suggesting || !prompt.value.trim();
    submit.textContent = suggesting ? 'Готовим ответ…' : actions[mode.value];
    mode.disabled = suggesting;
    prompt.disabled = suggesting;
    promptLabel.textContent = editing ? 'Что изменить на таймлайне' : 'О чём ролик';
    prompt.placeholder = editing
      ? 'Например, сделай формат 9:16 и поставь маркер на 5-й секунде'
      : 'Например, короткий ролик о поездке в горы в дождливый день';
    hint.textContent = editing
      ? 'OpenRouter получит запрос, настройки кадра, тайминги, типы клипов и список доступных эффектов. Медиа и имена файлов остаются на устройстве. Правки применяются после подтверждения.'
      : 'Используются лимиты твоего аккаунта. В OpenRouter отправляется только текст запроса, видео и проект остаются на устройстве.';
    form.setAttribute('aria-busy', String(suggesting));
  }

  function notify(text = '', error = false) {
    message.textContent = text;
    message.hidden = !text;
    message.classList.toggle('is-error', error);
  }

  function friendlyError(error, fallback) {
    const details = typeof error === 'string' ? error : error?.message;
    return typeof details === 'string' && details.trim() ? details.trim().slice(0, 280) : fallback;
  }

  function clearProposal() {
    if (proposal) result.hidden = true;
    proposal = null;
    apply.hidden = true;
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
      clearProposal();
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

    const currentMode = mode.value;
    let editorContext;
    clearProposal();
    result.hidden = true;
    if (currentMode === 'edit') {
      try {
        editorContext = prepareEditorContext(window.miroEditor?.context());
      } catch (error) {
        notify(friendlyError(error, 'Не удалось прочитать текущий таймлайн.'), true);
        return;
      }
    }

    const revision = ++suggestionRevision;
    suggesting = true;
    copyStatus.textContent = '';
    notify('Отправляем запрос…');
    render();
    let received = false;
    try {
      const args = {prompt: text, mode: currentMode};
      if (editorContext) args.editorContext = editorContext.metadata;
      const response = await invoke('ai_suggest', args);
      received = true;
      if (revision !== suggestionRevision) return;
      if (typeof response !== 'string' || !response.trim()) {
        notify('Ответ пустой. Попробуй уточнить запрос.', true);
        return;
      }
      if (editorContext) {
        checkRevision(editorContext.revision);
        const steps = readEditorPlan(response.trim(), editorContext);
        resultTitle.textContent = 'Предложенный план';
        copy.hidden = true;
        apply.hidden = steps.length === 0;
        answer.textContent = steps.length
          ? steps.map((step, index) => `${index + 1}. ${step.description}`).join('\n')
          : 'Для этого запроса модель не предложила доступных правок.';
        if (steps.length) proposal = {actions: steps.map(step => step.action), revision: editorContext.revision};
      } else {
        resultTitle.textContent = 'Результат';
        copy.hidden = false;
        answer.textContent = response.trim();
      }
      result.hidden = false;
      notify(editorContext ? '' : 'Ответ готов.');
    } catch (error) {
      if (revision !== suggestionRevision) return;
      notify(friendlyError(error, 'Не удалось получить ответ. Попробуй ещё раз.'), true);
      if (!received && connection === 'connected') await refreshConnection();
    } finally {
      if (revision === suggestionRevision) {
        suggesting = false;
        render();
      }
    }
  }

  function applyProposal() {
    if (!proposal || suggesting || mode.value !== 'edit') return;
    const plan = proposal;
    clearProposal();
    try {
      checkRevision(plan.revision);
      const applied = window.miroEditor.applyPlan(plan.actions, plan.revision);
      notify(applied.changed ? 'План применён. Закрой помощника и нажми Ctrl+Z для отмены.' : 'План не изменил проект.');
    } catch (error) {
      notify(friendlyError(error, 'Не удалось применить план. Запроси новый.'), true);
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
  form.addEventListener('input', () => {
    clearProposal();
    render();
  });
  mode.addEventListener('change', () => {
    clearProposal();
    result.hidden = true;
    notify();
    render();
  });
  form.addEventListener('submit', suggest);
  copy.addEventListener('click', copyAnswer);
  apply.addEventListener('click', applyProposal);
  render();
})();
