import { $, backgrounds, escapeHTML, mediaURL } from './shared.js';
import { characterKey, claimChapter, exchangeCard, exchangeOptions, finishes, formatNumber, ranks,
  readRewards, rewardTarget, unlockedCharacters, wordProgress } from './rewards-store.js';

const rewardDialog = $('#rewardDialog');
const exchangeDialog = $('#exchangeDialog');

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

export function drawAlbum() {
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

export function drawExchange(message) {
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
  let message;
  try { message = await exchangeCard(key, variant); }
  catch { message = 'Не удалось сохранить обмен.'; }
  drawAlbum();
  drawExchange(message);
});

export function updateRewardButton(current) {
  const button = $('#chapterReward');
  if (!button) return;
  const state = readRewards();
  const claim = state.claims[`${current.book}/${current.chapter}`];
  button.textContent = claim ? 'Итог главы' : 'Завершить главу';
  $('#chapterRewardProgress').textContent = wordProgress(state);
}

export async function showChapterReward(button, current) {
  const { book, chapter } = current;
  button.disabled = true;
  $('#rewardError').textContent = '';
  let reward;
  try {
    reward = await claimChapter(book, chapter);
  } catch {
    reward = null;
  }
  button.disabled = false;
  if (!button.isConnected) return;
  if (!reward) {
    $('#rewardError').textContent = 'Не удалось сохранить награду. Попробуйте ещё раз.';
    return;
  }
  updateRewardButton(current);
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
