(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.GlideVrAudio = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  let ctx = null;
  let enabled = true;
  let masterVolume = 0.25;

  function ensureContext() {
    if (!enabled || masterVolume <= 0) return null;
    const AudioCtx = typeof window !== 'undefined' && (window.AudioContext || window.webkitAudioContext);
    if (!AudioCtx) return null;
    if (!ctx) {
      try { ctx = new AudioCtx(); } catch (e) { return null; }
    }
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    return ctx;
  }

  function tone(audio, freq, startOffset, duration, gainPeak, type, endFreq) {
    const now = audio.currentTime + startOffset;
    const osc = audio.createOscillator();
    const gain = audio.createGain();
    osc.type = type || 'sine';
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq && endFreq !== freq) {
      osc.frequency.exponentialRampToValueAtTime(endFreq, now + duration);
    }
    const peak = Math.max(0.0001, gainPeak * masterVolume);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(peak, now + Math.min(0.015, duration * 0.25));
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(gain);
    gain.connect(audio.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  function noiseBurst(audio, startOffset, duration, cutoff, gainPeak, options) {
    const sampleRate = audio.sampleRate;
    const length = Math.max(1, Math.floor(sampleRate * duration));
    const buffer = audio.createBuffer(1, length, sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i += 1) data[i] = Math.random() * 2 - 1;
    const src = audio.createBufferSource();
    src.buffer = buffer;
    const filter = audio.createBiquadFilter();
    filter.type = (options && options.type) || 'bandpass';
    filter.frequency.setValueAtTime(cutoff, audio.currentTime + startOffset);
    if (options && options.endCutoff) {
      filter.frequency.exponentialRampToValueAtTime(options.endCutoff, audio.currentTime + startOffset + duration);
    }
    filter.Q.setValueAtTime((options && options.q) || 1.4, audio.currentTime + startOffset);
    const gain = audio.createGain();
    const now = audio.currentTime + startOffset;
    const peak = Math.max(0.0001, gainPeak * masterVolume);
    const attack = (options && options.attack) || 0.015;
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(peak, now + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(audio.destination);
    src.start(now);
    src.stop(now + duration + 0.02);
  }

  function smudge(audio, startOffset, duration, cutoff, gainPeak) {
    noiseBurst(audio, startOffset, duration, cutoff, gainPeak, {
      type: 'lowpass', q: 0.7, attack: 0.028, endCutoff: Math.max(80, cutoff * 0.45)
    });
  }

  // Chiptune arpeggio rendered at a low sample rate and quantized to a few levels.
  function chipSweep(audio, notes, step, gainPeak, tail) {
    const rate = 8000;
    const duration = notes.length * step + tail;
    const length = Math.floor(rate * duration);
    const buffer = audio.createBuffer(1, length, rate);
    const data = buffer.getChannelData(0);
    let phase = 0;
    let bassPhase = 0;
    for (let i = 0; i < length; i += 1) {
      const t = i / rate;
      const index = Math.min(notes.length - 1, Math.floor(t / step));
      const local = t - index * step;
      const vibrato = 1 + 0.012 * Math.sin(t * 2 * Math.PI * 9);
      const freq = notes[index] * vibrato;
      phase = (phase + freq / rate) % 1;
      bassPhase = (bassPhase + (notes[index] / 4) / rate) % 1;
      const pulse = phase < 0.25 ? 1 : -1;
      const bass = bassPhase < 0.5 ? 4 * bassPhase - 1 : 3 - 4 * bassPhase;
      const last = index === notes.length - 1;
      const env = last ? Math.max(0, 1 - local / (step + tail)) : Math.max(0.35, 1 - local / step);
      const attack = Math.min(1, t / 0.01);
      const sample = (pulse * 0.45 + bass * 0.55) * env * attack;
      data[i] = Math.round(sample * 8) / 8;
    }
    const src = audio.createBufferSource();
    src.buffer = buffer;
    const filter = audio.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 2600;
    const gain = audio.createGain();
    gain.gain.value = Math.max(0.0001, gainPeak * masterVolume);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(audio.destination);
    src.start(audio.currentTime);
  }

  function configure(options) {
    if (!options) return;
    if (options.soundsEnabled !== undefined) enabled = Boolean(options.soundsEnabled);
    if (Number.isFinite(options.soundVolume)) masterVolume = Math.max(0, Math.min(1, options.soundVolume));
  }

  function unlock() {
    ensureContext();
  }

  function play(name) {
    const audio = ensureContext();
    if (!audio) return;
    switch (name) {
      case 'menuOpen':
        tone(audio, 587.33, 0, 0.11, 0.35, 'triangle');
        tone(audio, 880, 0.055, 0.14, 0.32, 'sine');
        break;
      case 'menuClose':
        tone(audio, 880, 0, 0.09, 0.28, 'sine');
        tone(audio, 587.33, 0.05, 0.13, 0.28, 'triangle');
        break;
      case 'hover':
        tone(audio, 740, 0, 0.032, 0.12, 'sine');
        break;
      case 'select':
        tone(audio, 659.25, 0, 0.09, 0.32, 'triangle');
        tone(audio, 987.77, 0.03, 0.11, 0.22, 'sine');
        break;
      case 'modeManual':
        tone(audio, 523.25, 0, 0.09, 0.32, 'sine');
        tone(audio, 659.25, 0.05, 0.13, 0.34, 'triangle');
        break;
      case 'modeAuto':
      case 'modeConstant':
        tone(audio, 587.33, 0, 0.16, 0.3, 'triangle');
        tone(audio, 880, 0.02, 0.18, 0.26, 'sine');
        break;
      case 'modeHarpoon':
        tone(audio, 659.25, 0, 0.07, 0.28, 'triangle');
        tone(audio, 987.77, 0.045, 0.08, 0.28, 'triangle');
        tone(audio, 1318.5, 0.09, 0.13, 0.25, 'sine');
        break;
      case 'thrustOn':
        tone(audio, 392, 0, 0.11, 0.32, 'triangle', 587.33);
        break;
      case 'thrustOff':
        tone(audio, 587.33, 0, 0.12, 0.28, 'triangle', 392);
        break;
      case 'gravityOn':
        tone(audio, 220, 0, 0.16, 0.42, 'sine', 123.47);
        tone(audio, 329.63, 0, 0.08, 0.18, 'triangle', 196);
        break;
      case 'gravityOff':
        tone(audio, 440, 0, 0.11, 0.28, 'sine', 659.25);
        tone(audio, 880, 0.06, 0.14, 0.22, 'sine');
        break;
      case 'quickGazeOn':
        tone(audio, 880, 0, 0.055, 0.28, 'sine');
        tone(audio, 1174.66, 0.055, 0.075, 0.3, 'sine');
        break;
      case 'quickGazeOff':
        tone(audio, 740, 0, 0.12, 0.28, 'sine', 587.33);
        break;
      case 'mapPrev':
        tone(audio, 659.25, 0, 0.065, 0.24, 'triangle');
        break;
      case 'mapNext':
        tone(audio, 783.99, 0, 0.065, 0.24, 'triangle');
        break;
      case 'harpoonCharge':
        tone(audio, 440, 0, 0.08, 0.16, 'sine', 523.25);
        break;
      case 'harpoonFire':
        noiseBurst(audio, 0, 0.14, 1800, 0.36);
        tone(audio, 320, 0, 0.13, 0.34, 'triangle', 960);
        break;
      case 'harpoonHit':
        tone(audio, 196, 0, 0.11, 0.42, 'triangle', 110);
        tone(audio, 987.77, 0.02, 0.14, 0.26, 'sine');
        break;
      case 'harpoonMiss':
        tone(audio, 185, 0, 0.07, 0.28, 'sine', 140);
        tone(audio, 140, 0.08, 0.09, 0.22, 'sine', 110);
        break;
      case 'harpoonArrive':
        tone(audio, 987.77, 0, 0.09, 0.24, 'sine');
        tone(audio, 1318.5, 0.05, 0.14, 0.22, 'sine');
        break;
      case 'playerBump':
        smudge(audio, 0, 0.22, 520, 0.4);
        tone(audio, 92, 0, 0.18, 0.38, 'triangle', 54);
        tone(audio, 168, 0.02, 0.12, 0.16, 'sine', 90);
        break;
      case 'harpoonBump':
        smudge(audio, 0, 0.18, 680, 0.34);
        tone(audio, 124, 0, 0.14, 0.3, 'triangle', 72);
        tone(audio, 246, 0.03, 0.1, 0.14, 'sine', 140);
        break;
      case 'cloneEnter':
        chipSweep(audio, [392, 523.25, 659.25, 783.99, 1046.5, 1318.5], 0.07, 0.42, 0.32);
        noiseBurst(audio, 0.12, 0.42, 700, 0.14, { endCutoff: 3200, attack: 0.18 });
        tone(audio, 196, 0.3, 0.4, 0.22, 'triangle', 392);
        break;
      case 'cloneExit':
        chipSweep(audio, [1046.5, 783.99, 659.25, 523.25, 392], 0.065, 0.36, 0.26);
        tone(audio, 392, 0.22, 0.32, 0.18, 'triangle', 196);
        break;
      case 'companionLaugh':
        tone(audio, 523.25, 0, 0.07, 0.22, 'sine', 659.25);
        tone(audio, 659.25, 0.09, 0.07, 0.2, 'sine', 783.99);
        tone(audio, 587.33, 0.18, 0.08, 0.18, 'triangle', 698.46);
        tone(audio, 783.99, 0.28, 0.1, 0.16, 'sine');
        break;
      case 'companionHarpoon':
        tone(audio, 740, 0, 0.08, 0.16, 'sine', 988);
        tone(audio, 1174.66, 0.05, 0.1, 0.12, 'triangle');
        break;
      case 'companionMessage':
        tone(audio, 659.25, 0, 0.07, 0.14, 'sine');
        tone(audio, 783.99, 0.07, 0.08, 0.13, 'sine');
        tone(audio, 987.77, 0.15, 0.12, 0.12, 'triangle');
        break;
      default:
        tone(audio, 659.25, 0, 0.08, 0.24, 'sine');
        break;
    }
  }

  return { configure, unlock, play };
});
