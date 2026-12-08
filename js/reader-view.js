import { $, escapeHTML, mediaURL, novelArtKey } from './shared.js';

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

export function renderInlineArt({ src, alt, caption }, book, chapter, scene, index) {
  const url = mediaURL(src);
  if (!url) return '';
  return `<figure class="inline-art" data-art-key="${escapeHTML(novelArtKey(book, chapter, scene, index, url))}">
    <img src="${escapeHTML(url)}" alt="${escapeHTML(alt ?? '')}" loading="lazy" decoding="async">
    ${caption ? `<figcaption>${escapeHTML(caption)}</figcaption>` : ''}
  </figure>`;
}

export function renderChapter(book, chapter, novel, entry, cards, bookmarks) {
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
}
