export const ambience = (() => {
  const presets = {
    rain: { filter: 'highpass', frequency: 720, gain: .16, cycles: 0, depth: 0 },
    wind: { filter: 'lowpass', frequency: 380, gain: .34, cycles: 2, depth: .41 },
    waves: { filter: 'lowpass', frequency: 1150, gain: .26, cycles: 3, depth: .46 }
  };
  let context;
  let master;
  let noise;
  let playing;
  let volume = .4;

  function setVolume(value) {
    volume = value;
    if (master) master.gain.setTargetAtTime(volume, context.currentTime, .08);
  }

  async function enable() {
    if (!context) {
      const AudioContext = window.AudioContext || window.webkitAudioContext;
      if (!AudioContext) return false;
      try {
        context = new AudioContext();
        master = context.createGain();
        master.gain.value = volume;
        master.connect(context.destination);
      } catch {
        return false;
      }
    }
    try {
      await context.resume();
      return context.state === 'running';
    } catch {
      return false;
    }
  }

  function buildNoise(preset) {
    const sampleRate = context.sampleRate;
    const buffer = context.createBuffer(1, sampleRate * 12, sampleRate);
    const samples = buffer.getChannelData(0);
    for (let i = 0; i < samples.length; i++) {
      const phase = i / samples.length * 2 * Math.PI;
      const swell = 1 - preset.depth + preset.depth * Math.cos(phase * preset.cycles);
      samples[i] = (Math.random() * 2 - 1) * swell;
    }
    return buffer;
  }

  function play(name) {
    if (!context || playing?.name === name) return;
    const now = context.currentTime;
    if (playing) {
      const previous = playing;
      previous.gain.gain.cancelScheduledValues(now);
      previous.gain.gain.setTargetAtTime(0, now, .24);
      previous.source.stop(now + 1.15);
      playing = undefined;
    }
    const preset = presets[name];
    if (!preset) return;
    noise ??= new Map();
    if (!noise.has(name)) noise.set(name, buildNoise(preset));
    const source = context.createBufferSource();
    const filter = context.createBiquadFilter();
    const gain = context.createGain();
    source.buffer = noise.get(name);
    source.loop = true;
    filter.type = preset.filter;
    filter.frequency.value = preset.frequency;
    gain.gain.value = 0;
    source.connect(filter).connect(gain).connect(master);
    source.onended = () => {
      source.disconnect();
      filter.disconnect();
      gain.disconnect();
    };
    gain.gain.setTargetAtTime(preset.gain, now, .28);
    source.start();
    playing = { name, source, gain };
  }

  return { enable, play, setVolume };
})();
