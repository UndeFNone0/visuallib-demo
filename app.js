import { $ } from './js/shared.js';
import { bookFor, flushProgress, last, parseBookId } from './js/store.js';
import { drawCatalog, drawNovel, loadPublishedCatalog, resetCatalogFilters } from './js/catalog.js';
import { current, drawReader, leaveReader, prepareReaderRoute } from './js/reader.js';
import { drawAlbum, drawExchange, updateRewardButton } from './js/rewards.js';
import { goRead } from './js/navigation.js';
import './js/editor.js';
import './js/account.js';

const reader = $('#reader');
const library = $('#library');
const novelPage = $('#novelPage');
const album = $('#album');
const rewardDialog = $('#rewardDialog');
const exchangeDialog = $('#exchangeDialog');
const bookmarksDialog = $('#bookmarksDialog');

function route(offset) {
  prepareReaderRoute();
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
  leaveReader();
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
  resetCatalogFilters();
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
});
function resumeReading() {
  if (last) goRead(last.book, last.chapter, last.scene, last.paragraph, last.offset ?? 0);
}
$('#resume').addEventListener('click', resumeReading);
$('#mobileResume').addEventListener('click', resumeReading);
window.addEventListener('visuallib:navigate', event => route(event.detail));
window.addEventListener('hashchange', () => route());
window.addEventListener('pagehide', flushProgress);
window.addEventListener('storage', event => {
  if (event.key !== 'strok-chapter-rewards') return;
  if (!album.hidden) drawAlbum();
  if (exchangeDialog.open) drawExchange();
  if (current) updateRewardButton(current);
});
history.scrollRestoration = 'manual';
loadPublishedCatalog().then(() => {
  $('#resume').hidden = $('#mobileResume').hidden = !last || !bookFor(last.book)?.chapters[last.chapter]?.scenes[last.scene];
  route();
});
