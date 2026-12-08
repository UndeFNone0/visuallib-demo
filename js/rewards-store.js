import { bookFor, parseBookId, readLocal, writeLocal } from './store.js';

export const ranks = [
  ['common', 'Обычная', 65, 2, 10],
  ['rare', 'Редкая', 25, 5, 25],
  ['epic', 'Эпическая', 9, 12, 55],
  ['legendary', 'Легендарная', 1, 25, 110]
];
export const finishes = [
  ['standard', 'Стандартная', 75, 0],
  ['foil', 'С фольгой', 20, 6],
  ['prismatic', 'Призматическая', 5, 16]
];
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

export function readRewards() {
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

export function rewardTarget(state) {
  return state.awarded ? 4000 : 2000;
}

export const formatNumber = new Intl.NumberFormat('ru-RU');

export function wordProgress(state) {
  const target = rewardTarget(state);
  const numbers = [state.words, target].map(value => formatNumber.format(value));
  return `${numbers[0]} / ${numbers[1]} слов до карточки`;
}

export function withRewardLock(action) {
  return navigator.locks ? navigator.locks.request('visuallib-chapter-rewards', action) : action();
}

export function unlockedCharacters(state, onlyBook) {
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

export function characterKey(card) {
  return JSON.stringify([card.book, card.name.toLocaleLowerCase('ru')]);
}

export function ownsCard(state, card) {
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

export function exchangeOptions(state, character) {
  if (!character) return [];
  return ranks.flatMap(([rank, rankLabel, , , basePrice]) => finishes.map(([finish, finishLabel, , surcharge]) => ({
    card: { ...character, rank, finish },
    value: rank + '/' + finish,
    label: rankLabel + ' · ' + finishLabel,
    price: basePrice + surcharge
  }))).filter(option => !ownsCard(state, option.card));
}

export async function exchangeCard(key, variant) {
  return withRewardLock(() => {
    const state = readRewards();
    const character = unlockedCharacters(state).find(item => characterKey(item) === key);
    const option = exchangeOptions(state, character).find(item => item.value === variant);
    if (!option || state.shards < option.price) return 'Карточка недоступна или осколков недостаточно.';
    state.shards -= option.price;
    state.cards.push(option.card);
    return writeLocal('chapter-rewards', state) ? 'Карточка добавлена в альбом.' : 'Не удалось сохранить обмен.';
  });
}

export async function claimChapter(book, chapter) {
  const key = book + '/' + chapter;
  return withRewardLock(() => {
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
  });
}
