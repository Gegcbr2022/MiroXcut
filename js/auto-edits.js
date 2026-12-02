(() => {
  'use strict';

  const presets = [
    {
      recipe: {
        id: 'vertical-pulse', title: 'Вертикальный пульс', aspect: '9:16',
        analysis: 'even', spacing: 1.15, maxMarks: 14,
        effects: [
          {type: 'punch', duration: .28, params: {amount: 17, blur: .36}},
          {type: 'swing', duration: .36, params: {angle: 4, freq: 2, blur: .28}},
        ],
      },
      description: 'Формат 9:16. Лёгкие приближения и наклоны через равные интервалы.',
    },
    {
      recipe: {
        id: 'music-cut', title: 'В такт музыке', analysis: 'audio',
        spacing: .55, maxMarks: 24, split: true,
        effects: [
          {type: 'punch', duration: .22, params: {amount: 12, blur: .25}},
          {type: 'rgb', duration: .16, params: {amount: 9, angle: 25}},
        ],
      },
      description: 'Ставит метки на биты, разрезает видеоряд на основной дорожке и добавляет акценты.',
    },
    {
      recipe: {
        id: 'short-highlight', title: 'Яркое начало', analysis: 'scenes',
        highlight: 15, spacing: 1.3, maxMarks: 8,
        effects: [
          {type: 'tliqcut', duration: .32, params: {amt: 55, smear: 45, scale: 115, spd: 70}},
          {type: 'punch', duration: .3, params: {amount: 15, blur: .35}},
        ],
      },
      description: 'Добавляет акценты на сменах кадров в первые 15 секунд с начала выбранного клипа или проекта.',
    },
  ];

  function attach({getState, apply, undo}) {
    const exportButton = document.getElementById('exp');
    if (!exportButton || document.getElementById('auto-edits-launch')) return;

    const launcher = document.createElement('button');
    launcher.type = 'button';
    launcher.id = 'auto-edits-launch';
    launcher.className = 'tb';
    launcher.title = 'Автомонтаж';
    launcher.setAttribute('aria-label', 'Автомонтаж');
    launcher.setAttribute('aria-haspopup', 'dialog');
    launcher.setAttribute('aria-controls', 'auto-edits-dialog');
    launcher.innerHTML = '<span>Автомонтаж</span><span class="auto-edits-compact" aria-hidden="true">Авто</span>';
    exportButton.before(launcher);

    const dialog = document.createElement('dialog');
    dialog.id = 'auto-edits-dialog';
    dialog.className = 'auto-edits-dialog';
    dialog.setAttribute('aria-labelledby', 'auto-edits-title');
    dialog.innerHTML = `
      <form class="auto-edits-form">
        <header class="auto-edits-heading">
          <h2 id="auto-edits-title">Автомонтаж</h2>
          <button type="button" class="ib auto-edits-close" aria-label="Закрыть автомонтаж">×</button>
        </header>
        <div class="auto-edits-body">
          <fieldset class="auto-edits-choices">
            <legend>Выбери сценарий</legend>
            ${presets.map(({recipe, description}, index) => `
              <label class="auto-edits-option">
                <input type="radio" name="recipe" value="${recipe.id}" ${index === 0 ? 'checked' : ''}>
                <span><strong>${recipe.title}</strong><small>${description}</small></span>
              </label>`).join('')}
          </fieldset>
          <progress class="auto-edits-progress" aria-label="Ход автомонтажа" max="1" hidden></progress>
          <p class="auto-edits-status" role="status" hidden></p>
        </div>
        <footer class="auto-edits-actions">
          <button type="button" class="auto-edits-dismiss">Закрыть</button>
          <button type="button" id="auto-edits-undo" hidden>Отменить автомонтаж</button>
          <button type="submit" id="auto-edits-apply" class="acc">Применить</button>
        </footer>
      </form>`;
    document.body.append(dialog);

    const form = dialog.querySelector('form');
    const choices = dialog.querySelector('fieldset');
    const status = dialog.querySelector('[role="status"]');
    const progress = dialog.querySelector('progress');
    const applyButton = dialog.querySelector('#auto-edits-apply');
    const undoButton = dialog.querySelector('#auto-edits-undo');
    const closeButton = dialog.querySelector('.auto-edits-close');
    const dismissButton = dialog.querySelector('.auto-edits-dismiss');
    let job = null;
    let undoToken = null;

    const selected = () => presets.find(({recipe}) => recipe.id === form.elements.recipe.value).recipe;

    function setStatus(message = '', error = false) {
      if (status.textContent !== message) status.textContent = message;
      status.classList.toggle('is-error', error);
      status.hidden = !message;
    }

    function ready() {
      const state = getState();
      const unavailable = state.busy
        ? 'Дождись завершения текущей операции.'
        : !state.clipCount ? 'Добавь видео или фото на таймлайн.' : '';
      applyButton.disabled = Boolean(unavailable);
      const silent = selected().analysis === 'audio' && state.audioAvailable === false;
      setStatus(unavailable || (silent ? 'В проекте нет звука. Монтаж пойдёт через равные интервалы.' : ''));
      return !unavailable;
    }

    function choose() {
      choices.hidden = false;
      choices.disabled = false;
      applyButton.hidden = false;
      undoButton.hidden = true;
      dismissButton.textContent = 'Закрыть';
      dismissButton.classList.remove('acc');
      return ready();
    }

    function closeOrCancel() {
      if (!job) {
        dialog.close();
        return;
      }
      if (job.signal.aborted) return;
      job.abort();
      dismissButton.disabled = true;
      closeButton.disabled = true;
      setStatus('Отменяю автомонтаж…');
    }

    launcher.addEventListener('click', () => {
      if (dialog.open) return;
      choose();
      dialog.showModal();
      choices.querySelector('input:checked').focus({preventScroll: true});
    });
    choices.addEventListener('change', ready);
    closeButton.addEventListener('click', closeOrCancel);
    dismissButton.addEventListener('click', closeOrCancel);
    dialog.addEventListener('cancel', event => {
      event.preventDefault();
      closeOrCancel();
    });
    dialog.addEventListener('keydown', event => event.stopPropagation());
    dialog.addEventListener('close', () => launcher.focus({preventScroll: true}));

    form.addEventListener('submit', async event => {
      event.preventDefault();
      if (job || choices.hidden || !ready()) return;
      const recipe = selected();
      const controller = new AbortController();
      job = controller;
      undoToken = null;
      choices.disabled = true;
      applyButton.disabled = true;
      dismissButton.textContent = 'Отменить';
      progress.hidden = false;
      progress.removeAttribute('value');
      setStatus('Подготавливаю монтаж…');
      dismissButton.focus({preventScroll: true});
      try {
        const result = await apply(recipe, {
          signal: controller.signal,
          onProgress(fraction, message) {
            if (job !== controller || controller.signal.aborted) return;
            if (Number.isFinite(fraction)) progress.value = Math.max(0, Math.min(1, fraction));
            else progress.removeAttribute('value');
            if (message) setStatus(message);
          },
        });
        undoToken = result?.undoToken ?? null;
        choices.hidden = true;
        applyButton.hidden = true;
        undoButton.hidden = undoToken === null;
        dismissButton.textContent = 'Готово';
        dismissButton.classList.add('acc');
        setStatus(result?.description || 'Автомонтаж применён.');
      } catch (error) {
        choose();
        setStatus(controller.signal.aborted ? 'Автомонтаж отменён.' : error?.message || 'Не удалось применить автомонтаж.', !controller.signal.aborted);
      } finally {
        job = null;
        progress.hidden = true;
        dismissButton.disabled = false;
        closeButton.disabled = false;
        (applyButton.hidden || applyButton.disabled ? dismissButton : applyButton).focus({preventScroll: true});
      }
    });

    undoButton.addEventListener('click', () => {
      if (undoToken === null) return;
      const reverted = undo(undoToken);
      undoToken = null;
      choose();
      setStatus(reverted ? 'Автомонтаж отменён.' : 'После автомонтажа проект изменился. Ctrl+Z отменяет последние правки по порядку.', !reverted);
      (applyButton.disabled ? dismissButton : applyButton).focus({preventScroll: true});
    });
  }

  window.miroAutoEdits = Object.freeze({attach});
})();
