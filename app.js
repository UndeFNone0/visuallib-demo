const $ = selector => document.querySelector(selector);
const readLocal = (key, fallback) => {
  try { return JSON.parse(localStorage.getItem('strok-' + key)) ?? fallback; }
  catch { return fallback; }
};
const writeLocal = (key, value) => {
  try { localStorage.setItem('strok-' + key, JSON.stringify(value)); return true; }
  catch { return false; }
};
const books = readLocal('books', []);
const publishedBooks = new Map();
const parseBookId = id => /^\d+$/.test(id) ? Number(id) : id;
const bookFor = id => typeof parseBookId(id) === 'number' ? books[Number(id)] : publishedBooks.get(id);
const escapeHTML = value => String(value).replace(/[&<>"']/g, char =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
const backgrounds = { valley: 'Долина', archive: 'Архив', harbor: 'Пристань', forest: 'Лес' };
const mascots = { '': 'Без маскота', '🦊': 'Лис', '🦉': 'Сова', '🐈': 'Кот', '🐇': 'Кролик' };
const sounds = { '': 'Без звука', rain: 'Дождь', wind: 'Ветер', waves: 'Шум моря' };

function sceneLight(value) {
  return Number.isFinite(value) ? Math.min(140, Math.max(35, value)) : 100;
}

function mediaURL(input) {
  if (typeof input !== 'string' || !input.trim()) return '';
  try {
    const url = new URL(input, document.baseURI);
    return url.protocol === 'https:' || (url.protocol === 'http:' && url.origin === location.origin) ? url.href : '';
  } catch {
    return '';
  }
}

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

async function loadPublishedCatalog() {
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
const shelf = new Set(readLocal('shelf', []));
const shelfStatuses = { reading: 'Читаю', later: 'Отложено', finished: 'Прочитано' };
const shelfState = new Map(Object.entries(readLocal('shelf-statuses', {})));
const bookmarks = new Set(readLocal('paragraph-bookmarks', []));
let last = readLocal('progress', null);
const novelProgress = new Map(Object.entries(readLocal('novel-progress', {})));
if (last && !novelProgress.has(String(last.book))) novelProgress.set(String(last.book), last);
const seenArt = new Set(readLocal('seen-art', []));
let progressTimer = 0;
const ranks = [
  ['common', 'Обычная', 65, 2, 10],
  ['rare', 'Редкая', 25, 5, 25],
  ['epic', 'Эпическая', 9, 12, 55],
  ['legendary', 'Легендарная', 1, 25, 110]
];
const finishes = [
  ['standard', 'Стандартная', 75, 0],
  ['foil', 'С фольгой', 20, 6],
  ['prismatic', 'Призматическая', 5, 16]
];
let selectedGenre = 'Все';
let selectedShelfStatus = 'all';
let current = null;
let active = -1;
let frame = 0;
const reader = $('#reader');
const library = $('#library');
const novelPage = $('#novelPage');
const galleryDialog = $('#galleryDialog');
const album = $('#album');
const rewardDialog = $('#rewardDialog');
const exchangeDialog = $('#exchangeDialog');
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
const storedSettings = readLocal('reading-settings', {});
let openNovel;
let galleryItems = [];
const artObserver = new IntersectionObserver(entries => {
  let changed = false;
  for (const entry of entries) {
    if (!entry.isIntersecting || entry.intersectionRect.height < Math.min(150, entry.boundingClientRect.height * .35)) continue;
    const key = entry.target.closest('[data-art-key]')?.dataset.artKey;
    artObserver.unobserve(entry.target);
    if (!key || seenArt.has(key)) continue;
    seenArt.add(key);
    changed = true;
  }
  if (changed) writeLocal('seen-art', [...seenArt]);
}, { threshold: [0, .05, .15, .35] });

const readerSettings = [
  ['fontSize', 21, 'пкс', value => reader.style.setProperty('--reading-font', value + 'px')],
  ['lineHeight', 1.74, '', value => reader.style.setProperty('--reading-line', value)],
  ['paragraphGap', 16, 'пкс', value => reader.style.setProperty('--reading-gap', value + 'px')],
  ['paragraphIndent', 0, 'пкс', value => reader.style.setProperty('--reading-indent', value + 'px')],
  ['readerPadding', 24, 'пкс', value => reader.style.setProperty('--reading-padding', value + 'px')],
  ['gradientAngle', 135, '°', value => reader.style.setProperty('--reading-angle', value + 'deg')],
  ['columnWidth', 640, 'пкс', value => reader.style.setProperty('--reading-width', value + 'px')],
  ['panelOpacity', 10, '%', value => reader.style.setProperty('--reading-opacity', (100 - value) / 100)],
  ['soundVolume', 40, '%', value => ambience.setVolume(value / 100)]
];
const appearanceControls = [];
function saveReaderSettings() {
  writeLocal('reading-settings', storedSettings);
  queueProgress();
}

for (const [id, fallback, unit, apply] of readerSettings) {
  const input = $('#' + id);
  const output = $('#' + id + 'Value');
  input.value = storedSettings[id] ?? fallback;
  const update = () => {
    apply(input.valueAsNumber);
    output.textContent = [input.value, unit].filter(Boolean).join(' ');
  };
  update();
  if (id !== 'soundVolume') appearanceControls.push({ input, fallback, update });
  input.addEventListener('input', () => {
    update();
    storedSettings[id] = input.valueAsNumber;
    saveReaderSettings();
  });
}

const typefaces = {
  original: 'var(--serif)', georgia: 'Georgia, serif', sans: 'system-ui, sans-serif',
  verdana: 'Verdana, sans-serif', mono: 'monospace'
};
const readerBackground = $('#readerBackground');
function updateReaderBackground() {
  const background = readerBackground.value;
  const chapter = background === 'chapter';
  const gradient = background === 'gradient';
  reader.dataset.background = background;
  $('#readerColors').hidden = chapter;
  $('#readerColorLabel').textContent = gradient ? 'Начальный цвет' : 'Цвет фона';
  $('#readerGradientLabel').hidden = $('#readerGradientColor').hidden = $('#readerGradientAngle').hidden = !gradient;
  $('#readerPanelSetting').hidden = !chapter;
}

for (const [id, fallback, apply] of [
  ['readerBackground', 'chapter', updateReaderBackground],
  ['readerColor', '#181818', value => reader.style.setProperty('--reading-color', value)],
  ['readerGradientColor', '#343047', value => reader.style.setProperty('--reading-color-end', value)],
  ['readerInk', '#eeeeee', value => reader.style.setProperty('--reading-ink', value)],
  ['readerTypeface', 'original', value => reader.style.setProperty('--reading-face', typefaces[value])],
  ['readerAlign', 'left', value => reader.style.setProperty('--reading-align', value)]
]) {
  const input = $('#' + id);
  input.value = storedSettings[id] ?? fallback;
  if (!input.value) input.value = fallback;
  const update = () => apply(input.value);
  update();
  appearanceControls.push({ input, fallback, update });
  input.addEventListener('input', () => {
    update();
    storedSettings[id] = input.value;
    saveReaderSettings();
  });
}

$('#resetReaderSettings').addEventListener('click', () => {
  for (const { input, fallback, update } of appearanceControls) {
    input.value = fallback;
    delete storedSettings[input.id];
    update();
  }
  textMode.setAttribute('aria-pressed', 'false');
  writeLocal('text', false);
  applyMode();
  saveReaderSettings();
});

function goRead(book, chapter = 0, scene = 0, paragraph, offset) {
  const hash = '#read/' + book + '/' + chapter + '/' + scene + (paragraph === undefined ? '' : '/' + paragraph);
  if (location.hash !== hash) history.pushState(null, '', hash);
  route(offset);
}

function drawCatalog() {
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

function shelfStatus(id) {
  const saved = shelfState.get(String(id));
  return Object.hasOwn(shelfStatuses, saved) ? saved : 'later';
}

function toggleShelf(id) {
  if (shelf.has(id)) {
    shelf.delete(id);
    shelfState.delete(String(id));
    writeLocal('shelf-statuses', Object.fromEntries(shelfState));
  } else {
    shelf.add(id);
  }
  writeLocal('shelf', [...shelf]);
}

$('#books').addEventListener('change', event => {
  const field = event.target;
  if (!field.matches('[data-book-status]')) return;
  shelfState.set(field.dataset.bookStatus, field.value);
  writeLocal('shelf-statuses', Object.fromEntries(shelfState));
  drawCatalog();
  ($('[data-book-status="' + field.dataset.bookStatus + '"]') ||
    $('[data-shelf-filter="' + selectedShelfStatus + '"]'))?.focus();
});

function novelArtKey(book, chapter, scene, index, url) {
  return JSON.stringify([book, chapter, scene, index, url]);
}

function drawNovel(book, novel) {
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

function chapterCharacters(entry) {
  const characters = new Map();
  for (const scene of entry.scenes) {
    for (const card of scene.characters ?? []) {
      const key = card.name.toLocaleLowerCase('ru');
      characters.set(key, {
        ...card,
        portrait: card.portrait || characters.get(key)?.portrait,
        art: scene.art
      });
    }
  }
  return [...characters.values()];
}

function readRewards() {
  const state = readLocal('chapter-rewards', { claims: {}, cards: [], shards: 0, words: 0, awarded: 0 });
  if (state.words === undefined) {
    state.words = Object.keys(state.claims).reduce((total, key) => {
      const [id, chapter] = key.split('/');
      return total + chapterWords(bookFor(id)?.chapters[chapter]);
    }, 0);
    state.awarded = 0;
  }
  return state;
}

function chapterWords(entry) {
  return (entry?.scenes ?? []).reduce((count, scene) => count + scene.paragraphs.reduce(
    (total, text) => total + (text.match(/[\p{L}\p{N}]+(?:[-’'][\p{L}\p{N}]+)*/gu)?.length ?? 0), 0
  ), 0);
}

function rewardTarget(state) {
  return state.awarded ? 4000 : 2000;
}

const formatNumber = new Intl.NumberFormat('ru-RU');

function wordProgress(state) {
  const target = rewardTarget(state);
  const numbers = [state.words, target].map(value => formatNumber.format(value));
  return `${numbers[0]} / ${numbers[1]} слов до карточки`;
}

function withRewardLock(action) {
  return navigator.locks ? navigator.locks.request('visuallib-chapter-rewards', action) : action();
}

function unlockedCharacters(state, onlyBook) {
  const characters = new Map();
  for (const key of Object.keys(state.claims)) {
    const [id, chapter] = key.split('/');
    const book = parseBookId(id);
    if (onlyBook !== undefined && book !== onlyBook) continue;
    const novel = bookFor(book);
    const entry = novel?.chapters[chapter];
    if (!entry) continue;
    for (const { name, portrait, art } of chapterCharacters(entry)) {
      const character = { book, name, portrait, art, novel: novel.name };
      characters.set(characterKey(character), character);
    }
  }
  return [...characters.values()];
}

function characterKey(card) {
  return JSON.stringify([card.book, card.name.toLocaleLowerCase('ru')]);
}

function ownsCard(state, card) {
  const key = characterKey(card);
  return state.cards.some(saved => characterKey(saved) === key && saved.rank === card.rank && saved.finish === card.finish);
}

function pickTier(tiers) {
  let draw = Math.random() * 100;
  for (const tier of tiers) {
    draw -= tier[2];
    if (draw < 0) return tier;
  }
  return tiers.at(-1);
}

function rewardMarkup(card) {
  const art = Object.hasOwn(backgrounds, card.art) ? card.art : 'valley';
  const [rank, rankLabel] = ranks.find(([id]) => id === card.rank) ?? ranks[0];
  const [finish, finishLabel] = finishes.find(([id]) => id === card.finish) ?? finishes[0];
  const firstLetter = Array.from(card.name)[0] ?? '';
  const portraitURL = mediaURL(card.portrait);
  const portrait = portraitURL
    ? `<img src="${escapeHTML(portraitURL)}" alt="" loading="lazy">`
    : `<strong aria-hidden="true">${escapeHTML(firstLetter)}</strong>`;
  return `<article class="reward-card" data-rank="${rank}" data-finish="${finish}">
    <div class="reward-art art ${art}">${portrait}</div>
    <div class="reward-copy">
      <h3>${escapeHTML(card.name)}</h3>
      <p class="reward-tier">${rankLabel} · ${finishLabel}</p>
      <p>${escapeHTML(card.novel)}</p>
    </div>
  </article>`;
}

function drawAlbum() {
  const state = readRewards();
  const { cards, shards } = state;
  $('#shardTotal').textContent = 'Осколки · ' + shards;
  $('#albumRewardProgress').textContent = wordProgress(state);
  const meter = $('#albumRewardMeter');
  meter.max = rewardTarget(state);
  meter.value = Math.min(state.words, meter.max);
  $('#openExchange').hidden = !unlockedCharacters(state).length;
  $('#albumCards').innerHTML = cards.length
    ? cards.slice().reverse().map(rewardMarkup).join('')
    : '<p>Первая карточка выпадет, когда наберётся 2 000 слов в завершённых главах и в прочитанном появится персонаж.</p>';
}

function exchangeOptions(state, character) {
  if (!character) return [];
  return ranks.flatMap(([rank, rankLabel, , , basePrice]) => finishes.map(([finish, finishLabel, , surcharge]) => ({
    card: { ...character, rank, finish },
    value: rank + '/' + finish,
    label: rankLabel + ' · ' + finishLabel,
    price: basePrice + surcharge
  }))).filter(option => !ownsCard(state, option.card));
}

function drawExchange(message) {
  const state = readRewards();
  const characterSelect = $('#exchangeCharacter');
  const variantSelect = $('#exchangeVariant');
  const previousCharacter = characterSelect.value;
  const previousVariant = variantSelect.value;
  const characters = unlockedCharacters(state).filter(character => exchangeOptions(state, character).length);
  characterSelect.innerHTML = characters.map(character => `<option value="${escapeHTML(characterKey(character))}">
    ${escapeHTML(character.name)} · ${escapeHTML(character.novel)}
  </option>`).join('');
  if (characters.some(character => characterKey(character) === previousCharacter)) characterSelect.value = previousCharacter;
  const selected = characters.find(character => characterKey(character) === characterSelect.value);
  const variants = exchangeOptions(state, selected);
  variantSelect.innerHTML = variants.map(option =>
    `<option value="${option.value}">${option.label} · ${option.price} оск.</option>`
  ).join('');
  if (variants.some(option => option.value === previousVariant)) variantSelect.value = previousVariant;
  const option = variants.find(item => item.value === variantSelect.value);
  $('#confirmExchange').disabled = !option || option.price > state.shards;
  $('#exchangeBalance').textContent = message ?? (option
    ? `Осколков: ${state.shards}. Стоимость: ${option.price}.`
    : 'У вас уже есть все варианты открытых персонажей.');
}

$('#openExchange').addEventListener('click', () => {
  drawExchange();
  exchangeDialog.showModal();
});
$('#exchangeCharacter').addEventListener('change', () => drawExchange());
$('#exchangeVariant').addEventListener('change', () => drawExchange());
$('#exchangeForm').addEventListener('submit', async event => {
  event.preventDefault();
  const key = $('#exchangeCharacter').value;
  const variant = $('#exchangeVariant').value;
  $('#confirmExchange').disabled = true;
  const redeem = () => {
    const state = readRewards();
    const character = unlockedCharacters(state).find(item => characterKey(item) === key);
    const option = exchangeOptions(state, character).find(item => item.value === variant);
    if (!option || state.shards < option.price) return 'Карточка недоступна или осколков недостаточно.';
    state.shards -= option.price;
    state.cards.push(option.card);
    return writeLocal('chapter-rewards', state) ? 'Карточка добавлена в альбом.' : 'Не удалось сохранить обмен.';
  };
  let message;
  try { message = await withRewardLock(redeem); }
  catch { message = 'Не удалось сохранить обмен.'; }
  drawAlbum();
  drawExchange(message);
});

function updateRewardButton() {
  const button = $('#chapterReward');
  if (!button) return;
  const state = readRewards();
  const claim = state.claims[`${current.book}/${current.chapter}`];
  button.textContent = claim ? 'Итог главы' : 'Завершить главу';
  $('#chapterRewardProgress').textContent = wordProgress(state);
}

async function showChapterReward(button) {
  const { book, chapter } = current;
  const key = `${book}/${chapter}`;
  button.disabled = true;
  $('#rewardError').textContent = '';
  const claim = () => {
    const state = readRewards();
    const existing = state.claims[key];
    if (existing) return { result: existing, state, repeat: true };
    const words = chapterWords(bookFor(book).chapters[chapter]);
    const result = { words, rewards: [] };
    state.claims[key] = result;
    state.words += words;
    const candidates = unlockedCharacters(state, book);
    while (candidates.length && state.words >= rewardTarget(state)) {
      state.words -= rewardTarget(state);
      state.awarded += 1;
      const character = candidates[Math.floor(Math.random() * candidates.length)];
      const [rank, , , shardValue] = pickTier(ranks);
      const [finish] = pickTier(finishes);
      const card = { ...character, rank, finish };
      const duplicate = ownsCard(state, card);
      if (!duplicate) state.cards.push(card);
      else state.shards += shardValue;
      result.rewards.push({ card, shards: duplicate ? shardValue : 0 });
    }
    return writeLocal('chapter-rewards', state) ? { result, state, repeat: false } : null;
  };
  let reward;
  try {
    reward = await withRewardLock(claim);
  } catch {
    reward = null;
  }
  button.disabled = false;
  if (!button.isConnected || current?.book !== book || current.chapter !== chapter) return;
  if (!reward) {
    $('#rewardError').textContent = 'Не удалось сохранить награду. Попробуйте ещё раз.';
    return;
  }
  updateRewardButton();
  const { result, state, repeat } = reward;
  const drops = result.rewards ?? (result.card ? [result] : []);
  const shards = drops.reduce((total, drop) => total + drop.shards, 0);
  $('#rewardTitle').textContent = drops.length ? 'Награда за чтение' : 'Глава завершена';
  $('#rewardCard').innerHTML = drops.map(drop => rewardMarkup(drop.card)).join('');
  const notes = [repeat ? 'Эта глава уже учтена.' : `Засчитано слов: ${formatNumber.format(result.words)}.`];
  if (shards) notes.push(`Осколки за дубликаты: ${shards}.`);
  notes.push(wordProgress(state) + '.');
  if (state.words >= rewardTarget(state)) notes.push('Карточка выпадет, когда вы завершите главу с открытым персонажем.');
  $('#rewardMessage').textContent = notes.join(' ');
  if (!rewardDialog.open) rewardDialog.showModal();
}

function characterText(cards) {
  const names = new Map();
  for (const [id, card] of cards.entries()) {
    for (const term of [card.name, ...card.aliases]) names.set(term.toLocaleLowerCase('ru'), id);
  }
  if (!names.size) return escapeHTML;
  const terms = [...names.keys()].sort((a, b) => b.length - a.length)
    .map(term => [...term].map(char => '\\^$.*+?()[]{}|'.includes(char) ? '\\' + char : char).join(''));
  const pattern = new RegExp(`(?<![\\p{L}\\p{N}])(?:${terms.join('|')})(?![\\p{L}\\p{N}])`, 'giu');
  return text => {
    let result = '';
    let offset = 0;
    for (const match of text.matchAll(pattern)) {
      const id = names.get(match[0].toLocaleLowerCase('ru'));
      result += escapeHTML(text.slice(offset, match.index));
      result += `<button class="character-link" data-character-id="${id}">${escapeHTML(match[0])}</button>`;
      offset = match.index + match[0].length;
    }
    return result + escapeHTML(text.slice(offset));
  };
}

function renderInlineArt({ src, alt, caption }, book, chapter, scene, index) {
  const url = mediaURL(src);
  if (!url) return '';
  return `<figure class="inline-art" data-art-key="${escapeHTML(novelArtKey(book, chapter, scene, index, url))}">
    <img src="${escapeHTML(url)}" alt="${escapeHTML(alt ?? '')}" loading="lazy" decoding="async">
    ${caption ? `<figcaption>${escapeHTML(caption)}</figcaption>` : ''}
  </figure>`;
}

function drawReader(book, chapter, scene, paragraph, offset) {
  const novel = bookFor(book);
  const entry = novel.chapters[chapter];
  active = -1;
  const cards = entry.scenes.map((_, id) => charactersThrough(novel, chapter, id));
  current = { book, chapter, scenes: entry.scenes, cards };
  $('#readerNovel').href = '#novel/' + book;
  textMode.setAttribute('aria-pressed', String(readLocal('text', false)));
  applyMode();
  $('#chapter').innerHTML = novel.chapters.map(({ title }, id) => `<option value="${id}">${id + 1}. ${escapeHTML(title)}</option>`).join('');
  $('#chapter').value = chapter;
  const intro = novel.byline ? `<p class="preview-source">${escapeHTML(novel.byline)}</p>` : '';
  $('#story').innerHTML = `<h2>${escapeHTML(entry.title)}</h2>` + intro + entry.scenes.map(({ name, paragraphs, inlineArt }, id) => {
    const renderText = characterText(cards[id]);
    const images = new Map();
    for (const [index, art] of (inlineArt ?? []).entries()) {
      images.set(art.after, (images.get(art.after) ?? '') + renderInlineArt(art, book, chapter, id, index));
    }
    return `<section class="scene" id="scene-${id}" data-scene-index="${id}"><div class="kicker">СЦЕНА ${id + 1}</div><h3 tabindex="-1">${escapeHTML(name)}</h3>
    ${paragraphs.map((text, index) => {
      const key = `${book}/${chapter}/${id}/${index}`;
      const saved = bookmarks.has(key);
      return `<div class="story-paragraph" id="paragraph-${id}-${index}"><p>${renderText(text)}</p>
        <button class="paragraph-bookmark" data-paragraph-bookmark="${key}" aria-label="Закладка на абзаце ${index + 1}, сцена ${id + 1}" aria-pressed="${saved}">${saved ? '★' : '☆'}</button>
      </div>${images.get(index + 1) ?? ''}`;
    }).join('')}</section>`;
  }).join('') + `<div class="story-end"><div class="reward-finish">
    <button class="gold" id="chapterReward">Завершить главу</button>
    ${novel.chapters[chapter + 1] ? '<button class="outline" id="nextChapter">Следующая глава</button>' : '<a class="outline" href="#catalog">Вернуться в каталог</a>'}
  </div><p id="chapterRewardProgress" class="reward-progress"></p><p id="rewardError" role="status"></p></div>`;
  updateRewardButton();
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

function syncSound() {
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

function flushProgress() {
  clearTimeout(progressTimer);
  progressTimer = 0;
  if (last) {
    writeLocal('progress', last);
    novelProgress.set(String(last.book), last);
    writeLocal('novel-progress', Object.fromEntries(novelProgress));
  }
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
  last = { book: current.book, chapter: current.chapter, scene, paragraph, offset };
  if (!progressTimer) progressTimer = setTimeout(flushProgress, 180);
}

function applyMode() {
  const enabled = textMode.getAttribute('aria-pressed') === 'true';
  reading.classList.toggle('text-only', enabled);
  textMode.textContent = enabled ? 'Показать иллюстрации' : 'Только текст';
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

function route(offset) {
  readerMenu.setAttribute('aria-expanded', 'false');
  const match = /^#read\/([a-z][a-z0-9-]*|\d+)\/(\d+)\/(\d+)(?:\/(\d+))?$/.exec(location.hash);
  const book = parseBookId(match?.[1]);
  const chapter = Number(match?.[2]);
  const scene = Number(match?.[3]);
  const targetScene = bookFor(book)?.chapters[chapter]?.scenes[scene];
  const paragraph = Number(match?.[4]);
  const hasScene = Boolean(targetScene);
  const isAlbum = location.hash === '#album';
  const novelId = parseBookId(/^#novel\/([a-z][a-z0-9-]*|\d+)$/.exec(location.hash)?.[1]);
  const novel = bookFor(novelId);
  artObserver.disconnect();
  flushProgress();
  reader.hidden = !hasScene;
  library.hidden = hasScene || isAlbum || Boolean(novel);
  album.hidden = !isAlbum;
  novelPage.hidden = !novel;
  document.querySelectorAll('nav a').forEach(link => {
    if (link.hash === location.hash) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  });
  if (hasScene) {
    drawReader(book, chapter, scene, targetScene.paragraphs[paragraph] === undefined ? undefined : paragraph, offset);
    return;
  }
  current = null;
  syncSound();
  if (novel) {
    drawNovel(novelId, novel);
    window.scrollTo(0, 0);
    return;
  }
  if (isAlbum) {
    drawAlbum();
    window.scrollTo(0, 0);
    return;
  }
  if (location.hash !== '#catalog' && location.hash !== '#shelf') {
    $('.hero').hidden = false;
    window.scrollTo(0, 0);
  } else {
    $('.hero').hidden = location.hash === '#shelf';
  }
  selectedGenre = 'Все';
  selectedShelfStatus = 'all';
  $('#query').value = '';
  drawCatalog();
  if (location.hash === '#catalog' || location.hash === '#shelf') $('#catalog').scrollIntoView();
}

document.addEventListener('click', event => {
  const link = event.target.closest('a[href^="#"]');
  if (link && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey) {
    event.preventDefault();
    if (bookmarksDialog.open) bookmarksDialog.close();
    if (rewardDialog.open) rewardDialog.close();
    history.pushState(null, '', link.getAttribute('href'));
    route();
    return;
  }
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
  if (button.id === 'nextChapter') goRead(current.book, current.chapter + 1);
  if (button.id === 'chapterReward') showChapterReward(button);
  if (button.dataset.paragraphBookmark !== undefined) {
    const key = button.dataset.paragraphBookmark;
    if (bookmarks.has(key)) bookmarks.delete(key);
    else bookmarks.add(key);
    writeLocal('paragraph-bookmarks', [...bookmarks]);
    button.setAttribute('aria-pressed', String(bookmarks.has(key)));
    button.textContent = bookmarks.has(key) ? '★' : '☆';
  }
  if (button.dataset.removeBookmark !== undefined) {
    const key = button.dataset.removeBookmark;
    bookmarks.delete(key);
    writeLocal('paragraph-bookmarks', [...bookmarks]);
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
$('#query').addEventListener('input', drawCatalog);
function resumeReading() {
  if (last) goRead(last.book, last.chapter, last.scene, last.paragraph, last.offset ?? 0);
}
$('#resume').addEventListener('click', resumeReading);
$('#mobileResume').addEventListener('click', resumeReading);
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
  const enabled = textMode.getAttribute('aria-pressed') !== 'true';
  textMode.setAttribute('aria-pressed', String(enabled));
  writeLocal('text', enabled);
  applyMode();
  positionScene(scene);
  queueProgress();
});
window.addEventListener('hashchange', () => route());
window.addEventListener('pagehide', flushProgress);
window.addEventListener('storage', event => {
  if (event.key !== 'strok-chapter-rewards') return;
  if (!album.hidden) drawAlbum();
  if (exchangeDialog.open) drawExchange();
  if (current) updateRewardButton();
});
history.scrollRestoration = 'manual';
window.addEventListener('scroll', queueProgress, { passive: true });
window.addEventListener('resize', queueProgress);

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
  if (!writeLocal('books', updatedBooks)) {
    status.textContent = 'Не удалось сохранить главу в браузере. Попробуйте сократить текст.';
    return;
  }
  books[bookId] = updatedBooks[bookId];
  form.reset();
  clearSceneSettings();
  editor.close();
  goRead(bookId, chapterId);
});
loadPublishedCatalog().then(() => {
  $('#resume').hidden = $('#mobileResume').hidden = !last || !bookFor(last.book)?.chapters[last.chapter]?.scenes[last.scene];
  route();
});
