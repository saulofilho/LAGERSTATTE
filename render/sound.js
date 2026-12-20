// A small sound sketch with Web Audio: wind, the river, distant calls at
// dusk, a rumble when the volcano erupts and a swell when the river floods.
// Render side only: it reads the state, never writes it, and starts only
// when the listener turns it on (browsers need a click for audio anyway).

function noiseBuffer(ctx, seconds = 2) {
  const b = ctx.createBuffer(1, ctx.sampleRate * seconds, ctx.sampleRate), d = b.getChannelData(0);
  let last = 0;
  for (let i = 0; i < d.length; i++) { last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02; d[i] = last * 3.5; }   // brown noise
  return b;
}

function loop(ctx, buffer) {
  const s = ctx.createBufferSource();
  s.buffer = buffer; s.loop = true; s.start();
  return s;
}

export function createSound() {
  let ctx = null, master, wind, windGain, windFilter, river, riverGain, echo, on = false, nextCall = 0, lastHour = -1;

  function build() {
    ctx = new AudioContext();
    master = ctx.createGain(); master.gain.value = 0; master.connect(ctx.destination);
    const brown = noiseBuffer(ctx);
    // wind: brown noise through a slowly wandering low-pass
    windFilter = ctx.createBiquadFilter(); windFilter.type = 'lowpass'; windFilter.frequency.value = 400;
    windGain = ctx.createGain(); windGain.gain.value = 0.25;
    wind = loop(ctx, brown); wind.connect(windFilter).connect(windGain).connect(master);
    // the river: a steady band of brighter noise
    const white = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate), wd = white.getChannelData(0);
    for (let i = 0; i < wd.length; i++) wd[i] = Math.random() * 2 - 1;
    const rf = ctx.createBiquadFilter(); rf.type = 'bandpass'; rf.frequency.value = 900; rf.Q.value = 0.7;
    riverGain = ctx.createGain(); riverGain.gain.value = 0.035;
    river = loop(ctx, white); river.connect(rf).connect(riverGain).connect(master);
    // a long, dark echo for the calls: they come from far up the valley
    echo = ctx.createDelay(1.5); echo.delayTime.value = 0.42;
    const fb = ctx.createGain(); fb.gain.value = 0.45;
    const tone = ctx.createBiquadFilter(); tone.type = 'lowpass'; tone.frequency.value = 1400;
    echo.connect(tone).connect(fb).connect(echo);
    tone.connect(master);
  }

  /** A distant call: a falling, wavering tone, sent mostly into the echo. */
  function call(low) {
    const t = ctx.currentTime, o = ctx.createOscillator(), v = ctx.createGain(), lfo = ctx.createOscillator(), lg = ctx.createGain();
    o.type = 'triangle';
    const f = low ? 90 + Math.random() * 40 : 260 + Math.random() * 180;
    o.frequency.setValueAtTime(f * 1.25, t);
    o.frequency.exponentialRampToValueAtTime(f, t + 0.25);
    o.frequency.exponentialRampToValueAtTime(f * 0.7, t + (low ? 1.6 : 0.9));
    lfo.frequency.value = 5 + Math.random() * 4; lg.gain.value = f * 0.03;
    lfo.connect(lg).connect(o.frequency);
    v.gain.setValueAtTime(0, t);
    v.gain.linearRampToValueAtTime(low ? 0.09 : 0.05, t + 0.08);
    v.gain.exponentialRampToValueAtTime(0.0001, t + (low ? 1.8 : 1.0));
    o.connect(v); v.connect(echo); v.connect(master);
    o.start(t); lfo.start(t); o.stop(t + 2); lfo.stop(t + 2);
  }

  /** The eruption: a long sub rumble and a roar of noise, falling away over seconds. */
  function rumble() {
    const t = ctx.currentTime;
    const o = ctx.createOscillator(), v = ctx.createGain();
    o.type = 'sine'; o.frequency.setValueAtTime(48, t); o.frequency.exponentialRampToValueAtTime(28, t + 7);
    v.gain.setValueAtTime(0.0001, t); v.gain.exponentialRampToValueAtTime(0.5, t + 0.4); v.gain.exponentialRampToValueAtTime(0.0001, t + 8);
    o.connect(v).connect(master); o.start(t); o.stop(t + 8.2);
    const n = loop(ctx, noiseBuffer(ctx, 3)), f = ctx.createBiquadFilter(), ng = ctx.createGain();
    f.type = 'lowpass'; f.frequency.setValueAtTime(900, t); f.frequency.exponentialRampToValueAtTime(120, t + 6);
    ng.gain.setValueAtTime(0.0001, t); ng.gain.exponentialRampToValueAtTime(0.8, t + 0.2); ng.gain.exponentialRampToValueAtTime(0.0001, t + 6);
    n.connect(f).connect(ng).connect(master); n.stop(t + 6.2);
  }

  /** The flood: the river swells and falls back. */
  function swell() {
    const t = ctx.currentTime, g = riverGain.gain;
    g.cancelScheduledValues(t);
    g.setValueAtTime(g.value, t);
    g.linearRampToValueAtTime(0.16, t + 1.5);
    g.linearRampToValueAtTime(0.035, t + 9);
  }

  return {
    get on() { return on; },
    /** Turn the sound on or off. Must be called from a click. */
    toggle() {
      if (!ctx) build();
      on = !on;
      if (on) ctx.resume();
      const t = ctx.currentTime;
      master.gain.cancelScheduledValues(t);
      master.gain.setValueAtTime(master.gain.value, t);
      master.gain.linearRampToValueAtTime(on ? 0.8 : 0, t + 0.6);
      return on;
    },
    /** Called every frame with the state; `events` are chronicle records new since the last call. */
    update(state, events = [], paused = false) {
      if (!on || !ctx) return;
      const t = ctx.currentTime, h = state.time.hour;
      // wind rises in the afternoon and at night, and wanders
      const gust = 0.5 + 0.5 * Math.sin(t * 0.21) * Math.sin(t * 0.077 + 1);
      windFilter.frequency.setTargetAtTime(220 + 520 * gust, t, 0.8);
      windGain.gain.setTargetAtTime((h >= 13 && h <= 17) || h >= 21 || h <= 4 ? 0.32 : 0.18, t, 2);
      // calls at dusk (18–20 h), and now and then from the hunters at night
      if (h !== lastHour) { lastHour = h; nextCall = Math.min(nextCall, t + 0.5); }
      const dusk = h >= 18 && h <= 20, night = h >= 21 || h <= 4;
      if (!paused && (dusk || night) && t >= nextCall) {
        const herbs = state.animals.filter((a) => a.sp === 'reedback' || a.sp === 'hillmover').length;
        const hunt = state.animals.filter((a) => a.sp === 'sickleclaw' || a.sp === 'ironjaw').length;
        if (dusk && herbs) call(Math.random() < 0.3);
        else if (night && hunt && Math.random() < 0.35) call(true);
        nextCall = t + (dusk ? 1.2 + Math.random() * 2.5 : 4 + Math.random() * 6);
      }
      for (const e of events) {
        if (e.kind === 'eruption') rumble();
        else if (e.kind === 'flood') swell();
      }
    },
  };
}
