export const readLocal = (key, fallback) => {
  try { return JSON.parse(localStorage.getItem('strok-' + key)) ?? fallback; }
  catch { return fallback; }
};
export const writeLocal = (key, value) => {
  try { localStorage.setItem('strok-' + key, JSON.stringify(value)); return true; }
  catch { return false; }
};
export const books = readLocal('books', []);
export const publishedBooks = new Map();
export const parseBookId = id => /^\d+$/.test(id) ? Number(id) : id;
export const bookFor = id => typeof parseBookId(id) === 'number' ? books[Number(id)] : publishedBooks.get(id);

export const shelf = new Set(readLocal('shelf', []));
export const shelfStatuses = { reading: 'Читаю', later: 'Отложено', finished: 'Прочитано' };
const shelfState = new Map(Object.entries(readLocal('shelf-statuses', {})));
export const bookmarks = new Set(readLocal('paragraph-bookmarks', []));
export let last = readLocal('progress', null);
export const novelProgress = new Map(Object.entries(readLocal('novel-progress', {})));
if (last && !novelProgress.has(String(last.book))) novelProgress.set(String(last.book), last);
export const seenArt = new Set(readLocal('seen-art', []));
export let textOnly = readLocal('text', false) === true;
let progressTimer = 0;

export function setTextOnly(enabled) {
  textOnly = enabled;
  writeLocal('text', enabled);
}

export function shelfStatus(id) {
  const saved = shelfState.get(String(id));
  return Object.hasOwn(shelfStatuses, saved) ? saved : 'later';
}

export function toggleShelf(id) {
  if (shelf.has(id)) {
    shelf.delete(id);
    shelfState.delete(String(id));
    writeLocal('shelf-statuses', Object.fromEntries(shelfState));
  } else {
    shelf.add(id);
  }
  writeLocal('shelf', [...shelf]);
}

export function flushProgress() {
  clearTimeout(progressTimer);
  progressTimer = 0;
  if (last) {
    writeLocal('progress', last);
    novelProgress.set(String(last.book), last);
    writeLocal('novel-progress', Object.fromEntries(novelProgress));
  }
}


export function setShelfStatus(id, status) {
  if (!Object.hasOwn(shelfStatuses, status)) return;
  shelfState.set(String(id), status);
  writeLocal('shelf-statuses', Object.fromEntries(shelfState));
}

export function setBookmark(key, saved) {
  if (saved) bookmarks.add(key);
  else bookmarks.delete(key);
  writeLocal('paragraph-bookmarks', [...bookmarks]);
}

export function rememberArt(key) {
  if (seenArt.has(key)) return;
  seenArt.add(key);
  writeLocal('seen-art', [...seenArt]);
}

export function rememberProgress(progress) {
  last = progress;
  if (!progressTimer) progressTimer = setTimeout(flushProgress, 180);
}

export function saveBooks(updatedBooks) {
  if (!writeLocal('books', updatedBooks)) return false;
  books.splice(0, books.length, ...updatedBooks);
  return true;
}
