import { $, backgrounds, escapeHTML, mascots, mediaURL, sceneLight, sounds } from './shared.js';
import { books, saveBooks } from './store.js';
import { goRead } from './navigation.js';
import { renderInlineArt } from './reader-view.js';
import { syncSound } from './reader.js';
import { ambience } from '../ambience.js?v=modules';

const editor = $('#editor');
const form = $('#importForm');
const sceneSettings = $('#sceneSettings');
const status = $('#editorStatus');
const saveChapter = $('#saveChapter');
let draft = [];

function clearSceneSettings() {
  draft = [];
  sceneSettings.replaceChildren();
  saveChapter.hidden = true;
  status.textContent = '';
}

function options(entries) {
  return Object.entries(entries).map(([value, name]) =>
    `<option value="${value}">${name}</option>`).join('');
}

function chapterParagraphs(chunk) {
  return chunk.split(/\n[\t ]*\n+/).map(paragraph => paragraph.trim()).filter(Boolean);
}

for (const button of document.querySelectorAll('[data-open-editor]')) button.addEventListener('click', () => {
  $('#bookNames').innerHTML = books.map(book => `<option value="${escapeHTML(book.name)}"></option>`).join('');
  editor.showModal();
});
form.elements.text.addEventListener('input', clearSceneSettings);
$('#chapterFile').addEventListener('change', async event => {
  const file = event.target.files[0];
  if (!file) return;
  event.target.value = '';
  if (file.size > 1_000_000) {
    status.textContent = 'Для одной главы выберите файл до 1 МБ.';
    return;
  }
  try {
    form.elements.text.value = await file.text();
    clearSceneSettings();
  } catch {
    status.textContent = 'Не удалось прочитать файл. Текст можно вставить вручную.';
  }
});
$('#prepare').addEventListener('click', () => {
  if (!form.reportValidity()) return;
  clearSceneSettings();
  draft = form.elements.text.value.replace(/\r\n?/g, '\n')
    .split(/^\s*---\s*$/m).map(chunk => chunk.trim()).filter(Boolean);
  if (!draft.length) {
    status.textContent = 'Добавьте текст хотя бы одной сцены.';
    return;
  }
  const artOptions = options(backgrounds);
  const mascotOptions = options(mascots);
  const soundOptions = options(sounds);
  sceneSettings.innerHTML = draft.map((chunk, index) => `<fieldset>
    <legend>Сцена ${index + 1}</legend>
    <small>${escapeHTML(chunk.length > 140 ? chunk.slice(0, 140) + '…' : chunk)}</small>
    <label>Название сцены<input name="scene${index}" maxlength="120" placeholder="Сцена ${index + 1}"></label>
    <label>Фон<select name="art${index}">${artOptions}</select></label>
    <label>Маскот<select name="icon${index}">${mascotOptions}</select></label>
    <label>Звук сцены<select name="sound${index}">${soundOptions}</select></label>
    <label>Переход между фонами<select name="transition${index}"><option value="650">Плавно · 0,65 с</option><option value="1200">Медленно · 1,2 с</option><option value="0">Мгновенно</option></select></label>
    <label>Ссылка HTTPS на свой фон<input name="image${index}" type="url" pattern="https://.+" placeholder="Необязательно"></label>
    <label class="scene-light-control">Яркость фона <output for="sceneLight${index}">100 %</output>
      <input id="sceneLight${index}" name="lighting${index}" type="range" min="35" max="140" step="1" value="100" data-scene-light>
    </label>
    <label>Ссылка HTTPS на своего маскота<input name="sprite${index}" type="url" pattern="https://.+" placeholder="Необязательно"></label>
    <details class="inline-art-fields">
      <summary>Сюжетный арт между абзацами</summary>
      <label>Ссылка HTTPS на арт<input name="inlineSrc${index}" type="url" pattern="https://.+"></label>
      <label>После абзаца №<input name="inlineAfter${index}" type="number" min="1" max="${chapterParagraphs(chunk).length}" value="1"></label>
      <label>Что происходит на иллюстрации<input name="inlineAlt${index}" maxlength="160"></label>
    </details>
    <button type="button" class="outline" data-preview-scene="${index}">Предпросмотр сцены</button>
    <button type="button" class="outline" data-add-character>Добавить карточку персонажа</button>
  </fieldset>`).join('');
  draft.forEach((_, index) => {
    form.elements['art' + index].selectedIndex = index % Object.keys(backgrounds).length;
  });
  saveChapter.hidden = false;
});

sceneSettings.addEventListener('click', event => {
  const button = event.target.closest('button');
  if (button?.hasAttribute('data-preview-scene')) openScenePreview(Number(button.dataset.previewScene));
  if (button?.hasAttribute('data-add-character')) {
    button.insertAdjacentHTML('beforebegin', `<div class="character-fields" data-character-fields>
      <label>Имя персонажа<input data-card-name required maxlength="100"></label>
      <label>Другие формы имени через запятую<input data-card-aliases maxlength="240" placeholder="Например: царя, царю"></label>
      <label>Что уже известно в этой сцене<textarea data-card-description required rows="3" maxlength="800"></textarea></label>
      <label>Ссылка HTTPS на портрет<input data-card-portrait type="url" pattern="https://.+" placeholder="Необязательно"></label>
      <button type="button" class="outline" data-remove-character>Убрать карточку</button>
    </div>`);
    button.previousElementSibling.querySelector('input').focus();
  }
  if (button?.hasAttribute('data-remove-character')) {
    const fields = button.closest('[data-character-fields]');
    fields.parentElement.querySelector('[data-add-character]').focus();
    fields.remove();
  }
});

sceneSettings.addEventListener('input', event => {
  const input = event.target;
  if (input.matches('[data-scene-light]')) input.parentElement.querySelector('output').textContent = input.value + ' %';
});

function readDraftScene(data, chunk, index) {
  return {
    name: data.get('scene' + index).trim() || 'Сцена ' + (index + 1),
    art: data.get('art' + index),
    icon: data.get('icon' + index),
    sound: data.get('sound' + index),
    transition: Number(data.get('transition' + index)),
    lighting: sceneLight(Number(data.get('lighting' + index))),
    image: data.get('image' + index).trim(),
    sprite: data.get('sprite' + index).trim(),
    inlineArt: data.get('inlineSrc' + index).trim() ? [{
      src: data.get('inlineSrc' + index).trim(),
      after: Number(data.get('inlineAfter' + index)) || 1,
      alt: data.get('inlineAlt' + index).trim()
    }] : [],
    characters: [...sceneSettings.children[index].querySelectorAll('[data-character-fields]')].map(fields => ({
      name: fields.querySelector('[data-card-name]').value.trim(),
      aliases: fields.querySelector('[data-card-aliases]').value.split(',').map(alias => alias.trim()).filter(Boolean),
      description: fields.querySelector('[data-card-description]').value.trim(),
      portrait: fields.querySelector('[data-card-portrait]').value.trim()
    })).filter(card => card.name && card.description),
    paragraphs: chapterParagraphs(chunk)
  };
}

const preview = $('#scenePreview');
const previewSelect = $('#previewScene');
const previewSound = $('#previewSound');
let previewAudio = false;
let previewTrack = '';

function renderScenePreview() {
  const index = Number(previewSelect.value);
  const scene = readDraftScene(new FormData(form), draft[index], index);
  const backdrop = $('#previewBackdrop');
  const image = mediaURL(scene.image);
  backdrop.className = 'art ' + scene.art;
  backdrop.style.setProperty('--scene-light', String(scene.lighting / 100));
  backdrop.style.backgroundImage = image ? `url(${JSON.stringify(image)}), url("${scene.art}.jpg")` : '';
  const mascot = $('#previewMascot');
  const sprite = mediaURL(scene.sprite);
  mascot.textContent = scene.icon;
  mascot.classList.toggle('fox', Boolean(sprite) || scene.icon === '🦊');
  mascot.style.backgroundImage = sprite ? `url(${JSON.stringify(sprite)})` : '';
  mascot.hidden = !sprite && !scene.icon;
  mascot.setAttribute('aria-label', sprite ? 'Маскот сцены' : mascots[scene.icon]);
  const paragraphs = scene.paragraphs.map((paragraph, paragraphIndex) =>
    `<p>${escapeHTML(paragraph)}</p>` + scene.inlineArt
      .filter(art => art.after === paragraphIndex + 1)
      .map((art, ordinal) => renderInlineArt(art, 'draft', 0, index, ordinal)).join(''));
  $('#previewText').innerHTML = `<h3>${escapeHTML(scene.name)}</h3>` + paragraphs.join('');
  previewTrack = scene.sound;
  updatePreviewSound();
}

function updatePreviewSound() {
  const playing = Boolean(previewTrack && previewAudio);
  previewSound.disabled = !previewTrack;
  previewSound.setAttribute('aria-pressed', String(playing));
  previewSound.textContent = !previewTrack ? 'Без звука' : playing ? 'Выключить звук' : 'Проверить звук';
  ambience.play(playing ? previewTrack : '');
}

function openScenePreview(index) {
  const data = new FormData(form);
  previewSelect.replaceChildren(...draft.map((_, scene) =>
    new Option(data.get('scene' + scene).trim() || 'Сцена ' + (scene + 1), scene)));
  previewSelect.value = String(index);
  renderScenePreview();
  preview.showModal();
}

previewSelect.addEventListener('change', renderScenePreview);
previewSound.addEventListener('click', async () => {
  if (previewAudio) previewAudio = false;
  else {
    const enabled = await ambience.enable();
    if (!enabled || !preview.open) return;
    previewAudio = true;
  }
  updatePreviewSound();
});
preview.addEventListener('close', () => {
  previewAudio = false;
  syncSound();
});

form.addEventListener('submit', event => {
  event.preventDefault();
  if (!draft.length) {
    $('#prepare').click();
    return;
  }
  const data = new FormData(form);
  const name = data.get('book').trim();
  const title = data.get('chapter').trim();
  if (!name || !title) {
    status.textContent = 'Укажите название новеллы и главы.';
    return;
  }
  const scenes = draft.map((chunk, index) => readDraftScene(data, chunk, index));
  const existing = books.findIndex(book => book.name.toLocaleLowerCase('ru') === name.toLocaleLowerCase('ru'));
  const bookId = existing < 0 ? books.length : existing;
  const book = books[bookId] ?? { name, genre: data.get('genre'), art: scenes[0].art, chapters: [] };
  const chapterId = book.chapters.length;
  const updatedBooks = [...books];
  const description = data.get('description').trim() || book.description || '';
  const pageBackground = data.get('pageBackground').trim() || book.pageBackground || '';
  updatedBooks[bookId] = { ...book, description, pageBackground, chapters: [...book.chapters, { title, scenes }] };
  if (!saveBooks(updatedBooks)) {
    status.textContent = 'Не удалось сохранить главу в браузере. Попробуйте сократить текст.';
    return;
  }
  form.reset();
  clearSceneSettings();
  editor.close();
  goRead(bookId, chapterId);
});
