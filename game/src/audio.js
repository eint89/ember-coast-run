// Sound, synthesised live: engine note follows RPM, wind follows airspeed,
// gates chime, the stall warner beeps. No audio files, nothing to load.

export function makeAudio() {
  let ctx = null, engine = null, engineGain = null, windGain = null, master = null;
  let muted = false, stallTimer = 0;

  function start() {
    if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    master = ctx.createGain(); master.gain.value = 0.5; master.connect(ctx.destination);

    // Engine: two detuned saws through a lowpass, pitch tracks RPM.
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass'; filter.frequency.value = 420; filter.Q.value = 2.2;
    engineGain = ctx.createGain(); engineGain.gain.value = 0;
    filter.connect(engineGain); engineGain.connect(master);
    engine = [];
    for (const detune of [0, 7, -11]) {
      const osc = ctx.createOscillator();
      osc.type = detune === 0 ? 'sawtooth' : 'square';
      osc.frequency.value = 58; osc.detune.value = detune * 6;
      const g = ctx.createGain(); g.gain.value = detune === 0 ? 0.5 : 0.16;
      osc.connect(g); g.connect(filter); osc.start();
      engine.push(osc);
    }
    engine.filter = filter;

    // Wind: filtered noise, gain tracks airspeed.
    const len = ctx.sampleRate * 2;
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      last = last * 0.72 + white * 0.28;
      data[i] = last * 1.9;
    }
    const noise = ctx.createBufferSource();
    noise.buffer = buffer; noise.loop = true;
    const band = ctx.createBiquadFilter();
    band.type = 'bandpass'; band.frequency.value = 760; band.Q.value = 0.55;
    windGain = ctx.createGain(); windGain.gain.value = 0;
    noise.connect(band); band.connect(windGain); windGain.connect(master);
    noise.start();
  }

  function tone(freq, dur, type = 'sine', vol = 0.22, slideTo = null, delay = 0) {
    if (!ctx || muted) return;
    const t0 = ctx.currentTime + delay;
    const osc = ctx.createOscillator(), g = ctx.createGain();
    osc.type = type; osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
    g.gain.setValueAtTime(0, t0);
    g.gain.linearRampToValueAtTime(vol, t0 + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g); g.connect(master);
    osc.start(t0); osc.stop(t0 + dur + 0.05);
  }

  return {
    start,
    toggleMute() { muted = !muted; if (master) master.gain.value = muted ? 0 : 0.5; return muted; },
    update(a, dt) {
      if (!ctx) return;
      const rpmHz = 46 + a.rpm * 118;
      for (const osc of engine) osc.frequency.setTargetAtTime(rpmHz, ctx.currentTime, 0.06);
      engine.filter.frequency.setTargetAtTime(300 + a.rpm * 900, ctx.currentTime, 0.08);
      engineGain.gain.setTargetAtTime(a.crashed ? 0 : 0.05 + a.rpm * 0.13, ctx.currentTime, 0.09);
      windGain.gain.setTargetAtTime(Math.min(0.16, a.speed / 620), ctx.currentTime, 0.12);
      if (a.stall) {
        stallTimer -= dt;
        if (stallTimer <= 0) { tone(880, 0.16, 'square', 0.07); stallTimer = 0.42; }
      }
    },
    gate() { tone(784, 0.34, 'sine', 0.24); tone(1175, 0.5, 'sine', 0.2, null, 0.09); },
    liftoff() { tone(392, 0.4, 'triangle', 0.16, 587); },
    touchdown(hard) {
      tone(hard ? 70 : 96, 0.32, 'sine', 0.34, 44);
      if (hard) tone(180, 0.22, 'sawtooth', 0.1, 70);
    },
    crash() { tone(120, 0.9, 'sawtooth', 0.3, 30); tone(58, 1.1, 'sine', 0.36, 26); },
    fanfare() {
      [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.55, 'triangle', 0.22, null, i * 0.14));
    },
  };
}
