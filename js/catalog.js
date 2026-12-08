import { $, backgrounds, escapeHTML, mascots, mediaURL, novelArtKey, sceneLight, sounds } from './shared.js';
import { books, bookFor, novelProgress, parseBookId, publishedBooks, seenArt, setShelfStatus, shelf, shelfStatus, shelfStatuses, toggleShelf } from './store.js';
import { goRead } from './navigation.js';
import { readRewards } from './rewards-store.js';

let selectedGenre = 'Все';
let selectedShelfStatus = 'all';
const novelPage = $('#novelPage');
const galleryDialog = $('#galleryDialog');
let openNovel;
let galleryItems = [];

function normalizePublishedBook(book) {
  if (!book || typeof book.id !== 'string' || !/^[a-z][a-z0-9-]{0,62}$/.test(book.id)
    || typeof book.name !== 'string' || !book.name.trim() || !Array.isArray(book.chapters) || !book.chapters.length) return null;
  const art = Object.hasOwn(backgrounds, book.art) ? book.art : 'valley';
  const chapters = book.chapters.map(chapter => {
    if (!chapter || typeof chapter.title !== 'string' || !Array.isArray(chapter.scenes) || !chapter.scenes.length) return null;
    const scenes = chapter.scenes.map(scene => {
      if (!scene || typeof scene.name !== 'string' || !Array.isArray(scene.paragraphs) || !scene.paragraphs.length
        || !scene.paragraphs.every(paragraph => typeof paragraph === 'string')) return null;
      const { paragraphs } = scene;
      const inlineArt = (Array.isArray(scene.inlineArt) ? scene.inlineArt : []).flatMap(item => {
        const src = mediaURL(item?.src);
        if (!src || !Number.isInteger(item.after) || item.after < 1 || item.after > paragraphs.length) return [];
        return [{ after: item.after, src, alt: typeof item.alt === 'string' ? item.alt : '', caption: typeof item.caption === 'string' ? item.caption : '' }];
      });
      const characters = (Array.isArray(scene.characters) ? scene.characters : []).flatMap(card => {
        if (!card || typeof card.name !== 'string' || !card.name.trim() || typeof card.description !== 'string') return [];
        const aliases = Array.isArray(card.aliases) ? card.aliases.filter(alias => typeof alias === 'string' && alias.trim()) : [];
        return [{ name: card.name, description: card.description, aliases, portrait: mediaURL(card.portrait) }];
      });
      return {
        name: scene.name, paragraphs, inlineArt, characters,
        art: Object.hasOwn(backgrounds, scene.art) ? scene.art : art,
        icon: Object.hasOwn(mascots, scene.icon) ? scene.icon : '',
        sound: Object.hasOwn(sounds, scene.sound) ? scene.sound : '',
        transition: [0, 650, 1200].includes(scene.transition) ? scene.transition : 650,
        lighting: sceneLight(scene.lighting),
        image: mediaURL(scene.image), sprite: mediaURL(scene.sprite)
      };
    });
    return scenes.every(Boolean) ? { title: chapter.title, scenes } : null;
  });
  if (!chapters.every(Boolean)) return null;
  return {
    id: book.id, name: book.name, art, chapters,
    genre: typeof book.genre === 'string' && book.genre.trim() ? book.genre : 'Другое',
    description: typeof book.description === 'string' ? book.description : '',
    pageBackground: mediaURL(book.pageBackground),
    catalogNote: typeof book.catalogNote === 'string' ? book.catalogNote : '',
    byline: typeof book.byline === 'string' ? book.byline : ''
  };
}

export async function loadPublishedCatalog() {
  const status = $('#catalogStatus');
  try {
    const response = await fetch('catalog.json', { cache: 'no-cache' });
    if (!response.ok) throw new Error('Catalog request failed');
    const catalog = await response.json();
    if (!Array.isArray(catalog.books)) throw new Error('Catalog format is invalid');
    let skipped = 0;
    for (const rawBook of catalog.books) {
      const book = normalizePublishedBook(rawBook);
      if (!book || publishedBooks.has(book.id)) skipped++;
      else publishedBooks.set(book.id, book);
    }
    if (skipped) status.textContent = 'Часть каталога пропущена из-за ошибок в JSON.';
  } catch {
    status.textContent = 'Общий каталог не загрузился. Можно продолжить читать главы из этого браузера.';
  }
  status.hidden = !status.textContent;
  $('#demoLink').hidden = !publishedBooks.has('preview');
  $('#featuredStory').hidden = !publishedBooks.has('preview');
}
export function drawCatalog() {
  const isShelf = location.hash === '#shelf';
  const query = $('#query').value.trim().toLocaleLowerCase('ru');
  $('#shelfTitle').textContent = isShelf ? 'Моя полка' : 'Каталог новелл';
  const entries = [...publishedBooks, ...books.map((book, id) => [id, book])]
    .filter(([id]) => !isShelf || shelf.has(id));
  const hasBooks = entries.length > 0;
  const empty = $('#catalogEmpty');
  empty.hidden = hasBooks;
  $('.search').hidden = !hasBooks;
  const genreFilters = $('.filters:not(#shelfFilters)');
  genreFilters.hidden = !hasBooks;
  const statusFilters = $('#shelfFilters');
  statusFilters.hidden = !isShelf || !hasBooks;
  if (isShelf && hasBooks) {
    statusFilters.innerHTML = Object.entries({ all: 'Все статусы', ...shelfStatuses }).map(([value, label]) =>
      `<button class="filter" data-shelf-filter="${value}" aria-pressed="${value === selectedShelfStatus}">${label}</button>`
    ).join('');
  }
  $('#books').hidden = !hasBooks;
  if (!hasBooks) {
    $('#books').replaceChildren();
    empty.querySelector('p').textContent = isShelf
      ? 'Отмечайте новеллы звёздочкой, чтобы сохранить их на полке.'
      : 'В каталоге пока нет новелл.';
    empty.querySelector('a').hidden = !isShelf;
    return;
  }
  genreFilters.innerHTML = ['Все', ...new Set(entries.map(([, book]) => book.genre))].map(genre =>
    `<button class="filter" data-genre="${escapeHTML(genre)}" aria-pressed="${genre === selectedGenre}">${escapeHTML(genre)}</button>`
  ).join('');
  $('#books').innerHTML = entries.map(([id, book]) => {
    if ((selectedGenre !== 'Все' && book.genre !== selectedGenre)
      || (isShelf && selectedShelfStatus !== 'all' && shelfStatus(id) !== selectedShelfStatus)
      || !book.name.toLocaleLowerCase('ru').includes(query)) return '';
    const saved = shelf.has(id);
    const progress = isShelf ? novelProgress.get(String(id)) : undefined;
    const chapter = book.chapters[progress?.chapter];
    const scene = chapter?.scenes[progress.scene];
    const place = scene ? [
      `Глава ${progress.chapter + 1} · ${chapter.title}`,
      `Сцена ${progress.scene + 1} · ${scene.name}`,
      Number.isInteger(progress.paragraph) ? `Абзац ${progress.paragraph + 1}` : ''
    ].filter(Boolean) : [];
    return `<article class="book">
      <a class="cover art ${book.art}" href="#novel/${id}" aria-label="Открыть «${escapeHTML(book.name)}»"></a>
      <button class="save" data-save="${id}" aria-pressed="${saved}" aria-label="Закладка для «${escapeHTML(book.name)}»">${saved ? '★' : '☆'}</button>
      <div class="book-copy"><h3><a href="#novel/${id}">${escapeHTML(book.name)}</a></h3>
      <p>${book.catalogNote ? escapeHTML(book.catalogNote) : escapeHTML(book.genre) + ' · Главы: ' + book.chapters.length}</p>
      ${isShelf ? `<label class="book-status">Статус чтения<select data-book-status="${id}" aria-label="Статус чтения: ${escapeHTML(book.name)}">
        ${Object.entries(shelfStatuses).map(([value, label]) => `<option value="${value}" ${value === shelfStatus(id) ? 'selected' : ''}>${label}</option>`).join('')}
      </select></label>` : ''}
      ${scene ? `<div class="book-progress">
        ${place.map(line => `<span>${escapeHTML(line)}</span>`).join('')}
        <button class="outline" type="button" data-shelf-resume="${id}">Продолжить чтение</button>
      </div>` : ''}</div>
    </article>`;
  }).join('') || '<p>По этим условиям ничего не найдено.</p>';
}

$('#books').addEventListener('click', event => {
  const button = event.target.closest('[data-shelf-resume]');
  if (!button) return;
  const id = button.dataset.shelfResume;
  const progress = novelProgress.get(id);
  if (progress) goRead(id, progress.chapter, progress.scene, progress.paragraph, progress.offset ?? 0);
});

$('#books').addEventListener('change', event => {
  const field = event.target;
  if (!field.matches('[data-book-status]')) return;
  setShelfStatus(field.dataset.bookStatus, field.value);
  drawCatalog();
  ($('[data-book-status="' + field.dataset.bookStatus + '"]') ||
    $('[data-shelf-filter="' + selectedShelfStatus + '"]'))?.focus();
});

export function drawNovel(book, novel) {
  openNovel = book;
  const backdrop = mediaURL(novel.pageBackground);
  novelPage.className = 'novel-page art ' + novel.art;
  novelPage.style.backgroundImage = backdrop ? `url(${JSON.stringify(backdrop)})` : '';
  $('#novelCover').className = 'art novel-cover ' + novel.art;
  $('#novelName').textContent = novel.name;
  $('#novelMeta').textContent = novel.catalogNote || novel.genre;
  $('#novelSynopsis').textContent = novel.description ?? '';
  $('#novelSynopsis').hidden = !novel.description;
  $('#novelResume').textContent = novelProgress.has(String(book)) ? 'Продолжить чтение' : 'Читать с начала';
  const saved = shelf.has(book);
  $('#novelShelf').setAttribute('aria-pressed', String(saved));
  $('#novelShelf').textContent = saved ? 'На полке: ' + shelfStatuses[shelfStatus(book)] : 'Добавить на полку';
  const { claims } = readRewards();
  $('#novelChapters').innerHTML = novel.chapters.map(({ title }, chapter) => `<li>
    <a class="outline" href="#read/${book}/${chapter}/0">
      <span>${chapter + 1}. ${escapeHTML(title)}</span>${claims[book + '/' + chapter] ? '<small>Прочитана</small>' : ''}
    </a>
  </li>`).join('');
  const art = novel.chapters.flatMap((entry, chapter) => entry.scenes.flatMap((part, scene) =>
    (part.inlineArt ?? []).flatMap((item, index) => {
      const url = mediaURL(item.src);
      return url ? [{ ...item, url, key: novelArtKey(book, chapter, scene, index, url), scene: part.name }] : [];
    })));
  galleryItems = art.filter(image => seenArt.has(image.key));
  $('#novelGalleryTitle').parentElement.hidden = !art.length;
  $('#novelGalleryStatus').textContent = galleryItems.length
    ? `Открыто ${galleryItems.length} из ${art.length}`
    : 'Иллюстрации открываются по мере чтения.';
  $('#novelGallery').innerHTML = galleryItems.map((item, index) => `<button data-gallery-index="${index}" aria-label="Открыть арт: ${escapeHTML(item.alt || item.scene)}">
    <img src="${escapeHTML(item.url)}" alt="" loading="lazy">
  </button>`).join('');
}

$('#novelResume').addEventListener('click', () => {
  const progress = novelProgress.get(String(openNovel));
  if (progress) goRead(openNovel, progress.chapter, progress.scene, progress.paragraph, progress.offset ?? 0);
  else goRead(openNovel);
});
$('#novelShelf').addEventListener('click', () => {
  toggleShelf(openNovel);
  drawNovel(openNovel, bookFor(openNovel));
});


export function resetCatalogFilters() {
  selectedGenre = 'Все';
  selectedShelfStatus = 'all';
  $('#query').value = '';
}

document.addEventListener('click', event => {
  const button = event.target.closest('button');
  if (!button) return;
  if (button.dataset.galleryIndex !== undefined) {
    const item = galleryItems[Number(button.dataset.galleryIndex)];
    $('#galleryTitle').textContent = item.scene;
    $('#galleryImage').src = item.url;
    $('#galleryImage').alt = item.alt ?? '';
    $('#galleryCaption').textContent = item.caption ?? '';
    $('#galleryCaption').hidden = !item.caption;
    galleryDialog.showModal();
  }
  if (button.dataset.genre !== undefined) {
    selectedGenre = button.dataset.genre;
    drawCatalog();
    [...document.querySelectorAll('.filter')].find(item => item.dataset.genre === selectedGenre)?.focus();
  }
  if (button.dataset.shelfFilter !== undefined) {
    selectedShelfStatus = button.dataset.shelfFilter;
    drawCatalog();
    $('[data-shelf-filter="' + selectedShelfStatus + '"]')?.focus();
  }
  if (button.dataset.save !== undefined) {
    const id = parseBookId(button.dataset.save);
    toggleShelf(id);
    drawCatalog();
    ($('[data-save="' + id + '"]') || $('#catalogEmpty:not([hidden]) a:not([hidden])') || $('.filter'))?.focus();
  }
});
$('#query').addEventListener('input', drawCatalog);
