const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const script = fs.readFileSync(path.join(__dirname, '../js/ai-assistant.js'), 'utf8');
const localClipId = 'private-id-2026';
const privateFilename = 'C:/private/videos/camera.mp4';

function element() {
  const handlers = new Map();
  return {
    value: '', textContent: '', hidden: true, classList: {toggle() {}},
    before() {}, setAttribute() {},
    addEventListener: (name, fn) => handlers.set(name, fn),
    trigger: name => handlers.get(name)?.({preventDefault() {}}),
  };
}

async function load({response, revision = 'local-revision-42'}) {
  const elements = new Map();
  const select = name => {
    if (!elements.has(name)) elements.set(name, element());
    return elements.get(name);
  };
  const dialog = {
    ...element(),
    querySelector: select,
    showModal() { this.open = true; },
  };
  const context = {
    revision, duration: 8, fps: 24, playhead: 2, aspect: 'orig', busy: false,
    filename: privateFilename,
    clips: [
      {id: localClipId, start: 1, duration: 5, kind: 'video', volumeEditable: true, path: privateFilename},
      {id: 'private-id-2', start: 0, duration: 8, kind: 'audio', locked: true, volumeEditable: true},
      {id: 'private-id-3', start: 1, duration: 4, kind: 'video', volumeEditable: false},
    ],
    effects: [{type: 'vignette', name: 'Виньетка', source: privateFilename}],
  };
  const applied = [];
  const requests = [];
  const launcher = element();
  const window = {
    miroEditor: {
      context: () => context,
      applyPlan(actions, version) {
        applied.push({actions: JSON.parse(JSON.stringify(actions)), revision: version});
        return {changed: actions.length};
      },
    },
    __TAURI__: {core: {async invoke(command, args) {
      if (command === 'ai_status' || command === 'ai_sign_out') return {connected: command === 'ai_status'};
      assert.equal(command, 'ai_suggest');
      requests.push(args);
      return typeof response === 'function' ? response() : response;
    }}},
  };
  select('#ai-mode').value = 'ideas';
  vm.runInNewContext(script, {window, document: {
    getElementById: () => element(),
    createElement: type => type === 'dialog' ? dialog : launcher,
    body: {append() {}},
  }});
  launcher.trigger('click');
  await new Promise(resolve => setImmediate(resolve));

  const submit = (mode = 'edit') => {
    select('#ai-mode').value = mode;
    select('#ai-mode').trigger('change');
    select('#ai-prompt').value = 'Смонтируй ролик';
    return select('form').trigger('submit');
  };
  return {select, submit, applied, requests, context, responses: {
    message: select('[data-ai-message]'),
    result: select('[data-ai-result]'),
    answer: select('[data-ai-answer]'),
    apply: select('[data-ai-apply]'),
  }};
}

test('edit request shares sanitized context and applies all actions only after one confirmation', async () => {
  const actions = [
    {type: 'set_aspect', aspect: '4:5'},
    {type: 'set_volume', clipId: 'c1', volume: 75},
    {type: 'split', clipId: 'c1', time: 3},
    {type: 'add_effect', effect: 'vignette', start: 4, duration: 2, strength: 60},
    {type: 'set_marker', time: 5},
  ];
  const {applied, requests, responses, submit, context} = await load({response: JSON.stringify({actions})});
  await submit();
  assert.equal(requests[0].mode, 'edit');
  assert.equal(requests[0].editorContext.clips[0].id, 'c1');
  for (const privateValue of [privateFilename, localClipId, context.revision, 'private-id-2']) {
    assert.ok(!JSON.stringify(requests[0]).includes(privateValue));
  }
  assert.match(responses.answer.textContent, /Виньетка/);
  assert.equal(responses.result.hidden, false);
  assert.equal(responses.apply.hidden, false);
  assert.deepEqual(applied, []);

  responses.apply.trigger('click');
  responses.apply.trigger('click');
  assert.deepEqual(applied, [{
    actions: actions.map(action => action.clipId ? {...action, clipId: localClipId} : action),
    revision: context.revision,
  }]);
  assert.match(responses.message.textContent, /Ctrl\+Z/);
});

test('invalid actions reject the whole proposal without calling the editor', async t => {
  const invalid = [
    {type: 'open_path', path: privateFilename},
    {type: 'set_marker', time: '2.5'},
    {type: 'set_marker', time: 2, command: 'extra field'},
    {type: 'split', clipId: 'unknown', time: 3},
    {type: 'split', clipId: 'c2', time: 3},
    {type: 'split', clipId: 'c1', time: 1.01},
    {type: 'add_effect', effect: 'unknown', start: 0, duration: 4},
    {type: 'add_effect', effect: 'vignette', start: 5, duration: 4},
    {type: 'add_effect', effect: 'vignette', start: 5, duration: 0.01},
    {type: 'set_volume', clipId: 'c1', volume: 201},
    {type: 'set_volume', clipId: 'c3', volume: 70},
    {type: 'set_aspect', aspect: '4:3'},
  ];
  for (const action of invalid) {
    await t.test(JSON.stringify(action), async () => {
      const response = JSON.stringify({actions: [{type: 'set_aspect', aspect: '9:16'}, action]});
      const {applied, responses, submit} = await load({response});
      await submit();
      assert.equal(responses.result.hidden, true);
      assert.equal(responses.apply.hidden, true);
      assert.match(responses.message.textContent, /недопустимый план/);
      responses.apply.trigger('click');
      assert.deepEqual(applied, []);
    });
  }
});

test('timeline revisions are checked after the response and at confirmation', async () => {
  let resolveResponse;
  const response = new Promise(resolve => { resolveResponse = resolve; });
  const {applied, responses, submit, context} = await load({response});
  const pending = submit();
  const plan = JSON.stringify({actions: [{type: 'set_marker', time: 2}]});
  context.revision = 'changed-during-request';
  resolveResponse(plan);
  await pending;
  assert.equal(responses.apply.hidden, true);
  assert.match(responses.message.textContent, /Монтаж изменился/);

  await submit();
  assert.equal(responses.apply.hidden, false);
  context.revision = 'changed-after-preview';
  responses.apply.trigger('click');
  assert.deepEqual(applied, []);
  assert.equal(responses.apply.hidden, true);
  assert.match(responses.message.textContent, /Монтаж изменился/);
});

test('ordinary text answers omit editor metadata and remain copyable', async () => {
  const {applied, requests, responses, submit, select} = await load({response: 'Название ролика'});
  await submit('titles');
  assert.equal(requests[0].mode, 'titles');
  assert.deepEqual(Object.keys(requests[0]).sort(), ['mode', 'prompt']);
  assert.equal(responses.answer.textContent, 'Название ролика');
  assert.equal(select('[data-ai-copy]').hidden, false);
  assert.equal(responses.apply.hidden, true);
  assert.deepEqual(applied, []);
});

test('empty and discarded plans cannot be applied', async () => {
  let response = '```json\n{"actions":[]}\n```';
  const {applied, responses, submit, select} = await load({response: () => response});
  await submit();
  assert.equal(responses.result.hidden, false);
  assert.equal(responses.apply.hidden, true);

  response = JSON.stringify({actions: [{type: 'set_marker', time: 2}]});
  await submit();
  assert.equal(responses.apply.hidden, false);
  select('form').trigger('input');
  responses.apply.trigger('click');
  assert.deepEqual(applied, []);
  assert.equal(responses.result.hidden, true);
});
