export function goRead(book, chapter = 0, scene = 0, paragraph, offset) {
  const hash = '#read/' + book + '/' + chapter + '/' + scene + (paragraph === undefined ? '' : '/' + paragraph);
  if (location.hash !== hash) history.pushState(null, '', hash);
  window.dispatchEvent(new CustomEvent('visuallib:navigate', { detail: offset }));
}
