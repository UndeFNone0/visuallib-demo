import { $, escapeHTML, mascots, sceneLight } from './shared.js';
import { bookFor, bookmarks, flushProgress, rememberArt, rememberProgress, seenArt, setBookmark,
  setTextOnly, textOnly } from './store.js';
import { goRead } from './navigation.js';
import { showChapterReward, updateRewardButton } from './rewards.js';
import { initReaderSettings } from './reader-settings.js';
import { renderChapter } from './reader-view.js';
import { ambience } from '../ambience.js?v=modules';

export let current = null;
let active = -1;
let frame = 0;
const reader = $('#reader');
const reading = $('.reading');
const textMode = $('#mode');
const contentsDialog = $('#contentsDialog');
const contentsToggle = $('#openContents');
const readerMenu = $('#readerMenu');
const readerTools = readerMenu.closest('.reader-tools');

readerMenu.addEventListener('click', () => {
  readerMenu.setAttribute('aria-expanded', String(readerMenu.getAttribute('aria-expanded') === 'false'));
});

readerTools.addEventListener('click', event => {
  const action = event.target.closest('.reader-actions button');
  if (!action || readerMenu.getAttribute('aria-expanded') !== 'true') return;
  readerMenu.setAttribute('aria-expanded', 'false');
  if (document.activeElement === action) readerMenu.focus();
});

readerTools.addEventListener('keydown', event => {
  if (event.key !== 'Escape' || readerMenu.getAttribute('aria-expanded') !== 'true') return;
  readerMenu.setAttribute('aria-expanded', 'false');
  readerMenu.focus();
});
const bookmarksDialog = $('#bookmarksDialog');
const characterDialog = $('#characterDialog');
const soundToggle = $('#soundToggle');
let soundEnabled = false;

const artObserver = new IntersectionObserver(entries => {
  for (const entry of entries) {
    if (!entry.isIntersecting || entry.intersectionRect.height < Math.min(150, entry.boundingClientRect.height * .35)) continue;
    const key = entry.target.closest('[data-art-key]')?.dataset.artKey;
    artObserver.unobserve(entry.target);
    if (key) rememberArt(key);
  }
}, { threshold: [0, .05, .15, .35] });


function charactersThrough(novel, chapter, scene) {
  const cards = new Map();
  for (const [chapterId, entry] of novel.chapters.slice(0, chapter + 1).entries()) {
    const scenes = chapterId === chapter ? entry.scenes.slice(0, scene + 1) : entry.scenes;
    for (const part of scenes) {
      for (const card of part.characters ?? []) {
        const key = card.name.toLocaleLowerCase('ru');
        const previous = cards.get(key);
        cards.set(key, {
          ...card,
          aliases: [...new Set([...(previous?.aliases ?? []), ...card.aliases])],
          portrait: card.portrait || previous?.portrait
        });
      }
    }
  }
  return [...cards.values()];
}

export function drawReader(book, chapter, scene, paragraph, offset) {
  const novel = bookFor(book);
  const entry = novel.chapters[chapter];
  active = -1;
  const cards = entry.scenes.map((_, id) => charactersThrough(novel, chapter, id));
  current = { book, chapter, scenes: entry.scenes, cards };
  $('#readerNovel').href = '#novel/' + book;
  applyMode();
  renderChapter(book, chapter, novel, entry, cards, bookmarks);
  updateRewardButton(current);
  for (const image of $('#story').querySelectorAll('.inline-art img')) {
    if (seenArt.has(image.parentElement.dataset.artKey)) continue;
    if (image.complete && image.naturalWidth) artObserver.observe(image);
    else image.addEventListener('load', () => {
      if (image.isConnected && !reader.hidden) artObserver.observe(image);
    }, { once: true });
  }
  setScene(scene);
  if (paragraph !== undefined) {
    const target = $('#paragraph-' + scene + '-' + paragraph);
    if (offset === undefined) target.classList.add('bookmark-target');
    positionScene(scene, paragraph, offset);
  } else if (scene) positionScene(scene);
  else window.scrollTo(0, 0);
  queueProgress();
}

function readingLine() {
  return Math.min(100, innerHeight * .15);
}

function positionScene(id, paragraph, offset = 0) {
  const section = paragraph === undefined ? $('#scene-' + id) : $('#paragraph-' + id + '-' + paragraph);
  const top = section.getBoundingClientRect().top + scrollY;
  const within = Math.min(Math.max(0, offset), Math.max(0, section.offsetHeight - 1));
  window.scrollTo(0, Math.max(0, Math.ceil(top + within - (paragraph === undefined ? 8 : readingLine()))));
}

export function syncSound() {
  const scene = current?.scenes[active];
  ambience.play(soundEnabled && scene ? scene.sound : '');
}

function setScene(id) {
  if (active === id) return;
  active = id;
  const { name, art, icon, image, sprite, transition, lighting } = current.scenes[id];
  const illustration = document.createElement('div');
  illustration.id = 'sceneArt';
  illustration.className = 'art ' + art;
  illustration.style.setProperty('--scene-light', String(sceneLight(lighting) / 100));
  if (image) illustration.style.backgroundImage = `url(${JSON.stringify(image)}), url("${art}.jpg")`;
  const previous = $('#sceneArt');
  const duration = matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : (transition ?? 650);
  $('.scene-art-old')?.remove();
  if (previous.className !== 'art' && duration) {
    previous.removeAttribute('id');
    previous.classList.add('scene-art-old');
    previous.after(illustration);
    const fade = illustration.animate([{ opacity: 0 }, { opacity: 1 }], { duration, easing: 'ease-out' });
    fade.finished.then(() => previous.remove(), () => previous.remove());
  } else {
    previous.replaceWith(illustration);
  }
  $('#sceneNumber').textContent = `СЦЕНА ${id + 1} / ${current.scenes.length}`;
  $('#location').textContent = name;
  $('#mascot').textContent = icon;
  $('#mascot').classList.toggle('fox', Boolean(sprite) || icon === '🦊');
  $('#mascot').style.backgroundImage = sprite ? `url(${JSON.stringify(sprite)})` : '';
  $('#mascot').hidden = !icon && !sprite;
  if (duration && (icon || sprite)) $('#mascot').animate([{ opacity: 0 }, { opacity: 1 }], { duration });
  $('#mascot').dataset.scene = id;
  $('#mascot').setAttribute('aria-label', sprite ? 'Маскот сцены' : mascots[icon]);
  $('#mobileResume').hidden = false;
  $('#resume').hidden = false;
  syncSound();
}

function captureProgress(scene) {
  const line = readingLine();
  let paragraph;
  let offset = 0;
  const blocks = $('#scene-' + scene).querySelectorAll('.story-paragraph');
  for (const [index, block] of blocks.entries()) {
    const bounds = block.getBoundingClientRect();
    if (bounds.top > line) break;
    paragraph = index;
    offset = Math.max(0, Math.min(Math.floor(line - bounds.top), block.offsetHeight - 1));
  }
  rememberProgress({ book: current.book, chapter: current.chapter, scene, paragraph, offset });
}

function applyMode() {
  reading.classList.toggle('text-only', textOnly);
  textMode.setAttribute('aria-pressed', String(textOnly));
  textMode.textContent = textOnly ? 'Показать иллюстрации' : 'Только текст';
}

function queueProgress() {
  if (frame) return;
  frame = requestAnimationFrame(() => {
    frame = 0;
    if (!current) return;
    const line = readingLine();
    let scene = 0;
    document.querySelectorAll('.scene').forEach((section, index) => {
      if (section.getBoundingClientRect().top <= line) scene = index;
    });
    setScene(scene);
    captureProgress(scene);
    const distance = document.documentElement.scrollHeight - innerHeight;
    $('.reading-progress').style.width = `${distance > 0 ? Math.min(100, 100 * scrollY / distance) : 100}%`;
  });
}


export function prepareReaderRoute() {
  readerMenu.setAttribute('aria-expanded', 'false');
  artObserver.disconnect();
  flushProgress();
}

export function leaveReader() {
  current = null;
  syncSound();
}

document.addEventListener('click', event => {
  const button = event.target.closest('button');
  if (!button) return;
  if (button.id === 'nextChapter') goRead(current.book, current.chapter + 1);
  if (button.id === 'chapterReward') showChapterReward(button, current);
  if (button.dataset.paragraphBookmark !== undefined) {
    const key = button.dataset.paragraphBookmark;
    setBookmark(key, !bookmarks.has(key));
    button.setAttribute('aria-pressed', String(bookmarks.has(key)));
    button.textContent = bookmarks.has(key) ? '★' : '☆';
  }
  if (button.dataset.removeBookmark !== undefined) {
    const key = button.dataset.removeBookmark;
    setBookmark(key, false);
    const inText = $('[data-paragraph-bookmark="' + key + '"]');
    if (inText) {
      inText.setAttribute('aria-pressed', 'false');
      inText.textContent = '☆';
    }
    drawBookmarks();
    ($('#bookmarksList a') || $('#bookmarksDialog .close')).focus();
  }
  if (button.dataset.characterId !== undefined && current) {
    const id = Number(button.closest('[data-scene-index]').dataset.sceneIndex);
    const card = current.cards[id][Number(button.dataset.characterId)];
    $('#characterName').textContent = card.name;
    $('#characterDescription').textContent = card.description;
    const portrait = $('#characterPortrait');
    portrait.hidden = !card.portrait;
    if (card.portrait) portrait.src = card.portrait;
    else portrait.removeAttribute('src');
    characterDialog.showModal();
  }
  if (button.dataset.jumpScene !== undefined && current) {
    const chapter = Number(button.dataset.jumpChapter);
    const scene = Number(button.dataset.jumpScene);
    contentsDialog.close();
    goRead(current.book, chapter, scene);
    $('#scene-' + scene + ' h3').focus({ preventScroll: true });
  }
});
$('#chapter').addEventListener('change', event => goRead(current.book, Number(event.target.value)));
function drawBookmarks() {
  $('#bookmarksList').innerHTML = [...bookmarks].reverse().map(key => {
    const match = /^([a-z][a-z0-9-]*|\d+)\/(\d+)\/(\d+)\/(\d+)$/.exec(key);
    if (!match) return '';
    const [, id, chapter, scene, paragraph] = match;
    const book = bookFor(id);
    const entry = book?.chapters[chapter];
    const text = entry?.scenes[scene]?.paragraphs[paragraph];
    if (!text) return '';
    const excerpt = text.length > 92 ? text.slice(0, 92) + '…' : text;
    return `<div class="bookmark-row">
      <a class="outline" href="#read/${key}">${escapeHTML(excerpt)}<small>${escapeHTML(book.name)} · ${escapeHTML(entry.scenes[scene].name)}</small></a>
      <button class="outline" data-remove-bookmark="${key}" aria-label="Убрать закладку">×</button>
    </div>`;
  }).join('') || '<p>Нажмите звёздочку рядом с абзацем, чтобы сохранить его здесь.</p>';
}

$('#openBookmarks').addEventListener('click', () => {
  drawBookmarks();
  bookmarksDialog.showModal();
});
contentsToggle.addEventListener('click', () => {
  const chapters = bookFor(current.book).chapters;
  $('#contentsList').innerHTML = chapters.map(({ title, scenes }, chapter) => `<section>
    <h3>${chapter + 1}. ${escapeHTML(title)}</h3>
    ${scenes.map(({ name }, scene) =>
      `<button class="outline" data-jump-chapter="${chapter}" data-jump-scene="${scene}" ${chapter === current.chapter && scene === active ? 'aria-current="true"' : ''}>
        ${scene + 1}. ${escapeHTML(name)}
      </button>`).join('')}
  </section>`).join('');
  contentsDialog.showModal();
});
$('#openReaderSettings').addEventListener('click', () => $('#readerSettings').showModal());
soundToggle.addEventListener('click', async () => {
  soundToggle.disabled = true;
  soundEnabled = !soundEnabled && await ambience.enable();
  soundToggle.disabled = false;
  soundToggle.setAttribute('aria-pressed', String(soundEnabled));
  soundToggle.textContent = soundEnabled ? 'Звук включён' : 'Звук выключен';
  syncSound();
});
textMode.addEventListener('click', () => {
  const scene = active;
  setTextOnly(!textOnly);
  applyMode();
  positionScene(scene);
  queueProgress();
});
window.addEventListener('scroll', queueProgress, { passive: true });
window.addEventListener('resize', queueProgress);

initReaderSettings({ reader, applyMode, queueProgress });
