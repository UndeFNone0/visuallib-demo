export const $ = selector => document.querySelector(selector);
export const escapeHTML = value => String(value).replace(/[&<>"']/g, char =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
export const backgrounds = { valley: 'Долина', archive: 'Архив', harbor: 'Пристань', forest: 'Лес' };
export const mascots = { '': 'Без маскота', '🦊': 'Лис', '🦉': 'Сова', '🐈': 'Кот', '🐇': 'Кролик' };
export const sounds = { '': 'Без звука', rain: 'Дождь', wind: 'Ветер', waves: 'Шум моря' };

export function sceneLight(value) {
  return Number.isFinite(value) ? Math.min(140, Math.max(35, value)) : 100;
}

export function mediaURL(input) {
  if (typeof input !== 'string' || !input.trim()) return '';
  try {
    const url = new URL(input, document.baseURI);
    return url.protocol === 'https:' || (url.protocol === 'http:' && url.origin === location.origin) ? url.href : '';
  } catch {
    return '';
  }
}

export function novelArtKey(book, chapter, scene, index, url) {
  return JSON.stringify([book, chapter, scene, index, url]);
}
