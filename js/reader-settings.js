import { $ } from './shared.js';
import { readLocal, setTextOnly, writeLocal } from './store.js';
import { ambience } from '../ambience.js?v=modules';

export function initReaderSettings({ reader, applyMode, queueProgress }) {
  const storedSettings = readLocal('reading-settings', {});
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
    setTextOnly(false);
    applyMode();
    saveReaderSettings();
  });
}
