// Every sound is synthesised with WebAudio — no audio files, no network.
// Two primitives cover all of it: a sliding tone and a burst of filtered noise,
// both routed through one master bus (high-pass + compressor) with a mute switch.
// The context is created on the first user gesture; before that the game runs silent.

export function createAudio() {
  let ctx = null;
  let master = null;
  let noiseBuf = null;
  let muted = false;

  function ensure() {
    if (ctx) {
      if (ctx.state === 'suspended') ctx.resume();
      return true;
    }
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      ctx = new AC();
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 35;
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -18;
      comp.ratio.value = 6;
      master = ctx.createGain();
      master.gain.value = 0.5;
      hp.connect(comp);
      comp.connect(master);
      master.connect(ctx.destination);
      const len = ctx.sampleRate;
      noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = noiseBuf.getChannelData(0);
      for (let i = 0; i < len; i += 1) data[i] = Math.random() * 2 - 1;
    } catch {
      ctx = null;
      return false;
    }
    return true;
  }

  /** A tone that slides from f0 to f1 over dur seconds. */
  function tone(f0, f1, dur, type, vol, when = 0) {
    if (!ensure() || muted) return;
    const t0 = ctx.currentTime + when;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(30, f0), t0);
    osc.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t0 + dur);
    gain.gain.setValueAtTime(0, t0);
    gain.gain.linearRampToValueAtTime(vol, t0 + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
    osc.connect(gain);
    gain.connect(master);
    osc.start(t0);
    osc.stop(t0 + dur + 0.05);
  }

  /** A burst of white noise through a band-pass filter. */
  function noise(dur, freq, vol, when = 0, type = 'bandpass') {
    if (!ensure() || muted) return;
    const t0 = ctx.currentTime + when;
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    src.loop = true;
    src.playbackRate.value = 0.7 + Math.random() * 0.6;
    const filter = ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = freq;
    filter.Q.value = 0.9;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0, t0);
    gain.gain.linearRampToValueAtTime(vol, t0 + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(master);
    src.start(t0, Math.random() * 0.5);
    src.stop(t0 + dur + 0.05);
  }

  return {
    /** Call from any gesture so later sounds are allowed to play. */
    unlock() {
      ensure();
    },
    toggleMute() {
      muted = !muted;
      return muted;
    },
    isMuted() {
      return muted;
    },
    click() {
      tone(660, 520, 0.06, 'sine', 0.16);
    },
    kick(power = 0.5) {
      noise(0.09, 320, 0.32 + power * 0.25, 0, 'lowpass');
      tone(150, 70, 0.1, 'sine', 0.3 + power * 0.2);
    },
    pass() {
      noise(0.07, 1400, 0.14);
      tone(420, 640, 0.07, 'sine', 0.08);
    },
    bounce() {
      tone(220, 140, 0.06, 'sine', 0.12);
    },
    post() {
      tone(1180, 900, 0.16, 'square', 0.1);
      noise(0.1, 2400, 0.12);
    },
    save() {
      noise(0.16, 500, 0.3, 0, 'lowpass');
      tone(200, 90, 0.14, 'triangle', 0.22);
    },
    whistle(long = false) {
      const blows = long ? [0, 0.22, 0.44] : [0];
      for (const at of blows) {
        tone(2350, 2250, 0.18, 'square', 0.12, at);
        tone(2480, 2380, 0.18, 'square', 0.07, at);
      }
    },
    /** The crowd: a swell of noise that rises, holds, then falls away. */
    cheer(big = true) {
      if (!ensure() || muted) return;
      const dur = big ? 1.8 : 0.9;
      const t0 = ctx.currentTime;
      const src = ctx.createBufferSource();
      src.buffer = noiseBuf;
      src.loop = true;
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = 900;
      filter.Q.value = 0.5;
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.001, t0);
      gain.gain.exponentialRampToValueAtTime(big ? 0.5 : 0.28, t0 + 0.25);
      gain.gain.setValueAtTime(big ? 0.5 : 0.28, t0 + dur * 0.55);
      gain.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
      src.connect(filter);
      filter.connect(gain);
      gain.connect(master);
      src.start(t0, Math.random() * 0.5);
      src.stop(t0 + dur + 0.05);
      tone(523, 523, 0.14, 'triangle', 0.12, 0.05);
      tone(659, 659, 0.14, 'triangle', 0.12, 0.17);
      tone(784, 784, 0.22, 'triangle', 0.14, 0.29);
    },
    groan() {
      noise(0.7, 420, 0.16, 0, 'lowpass');
      tone(220, 140, 0.5, 'sawtooth', 0.05);
    },
  };
}
