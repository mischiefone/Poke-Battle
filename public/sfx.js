/* ===== Pokébattle sound engine: every sound is generated in code ===== */
const SFX = (() => {
  const S = { master: .8, music: .5, sfx: .9, muted: false, cries: true };
  try { Object.assign(S, JSON.parse(localStorage.getItem('pb_sound') || '{}')); } catch (e) {}
  const save = () => { try { localStorage.setItem('pb_sound', JSON.stringify(S)); } catch (e) {} };

  let ctx = null, master, sfxBus, musBus, revIn, noiseBuf, pan = 0;
  const rnd = (a, b) => a + Math.random() * (b - a);
  const mtof = m => 440 * Math.pow(2, (m - 69) / 12);
  const on = () => !!ctx && ctx.state === 'running' && !S.muted && !document.hidden;
  const T = () => ctx.currentTime + .04;
  const sideOf = s => (s === 'me' ? -.35 : .35); // sounds come from where the Pokémon stands

  function init() {
    if (ctx) return ctx;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    try { ctx = new AC(); } catch (e) { return null; }
    master = ctx.createGain();
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -16; comp.ratio.value = 5; comp.attack.value = .003; comp.release.value = .2;
    master.connect(comp); comp.connect(ctx.destination);
    sfxBus = ctx.createGain(); musBus = ctx.createGain();
    sfxBus.connect(master); musBus.connect(master);

    // a small reverb for magic-type sounds
    const len = Math.floor(ctx.sampleRate * 1.5), imp = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
      const d = imp.getChannelData(c);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.6);
    }
    const conv = ctx.createConvolver(); conv.buffer = imp;
    revIn = ctx.createGain(); revIn.connect(conv);
    const revOut = ctx.createGain(); revOut.gain.value = .7; conv.connect(revOut); revOut.connect(sfxBus);

    noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const nd = noiseBuf.getChannelData(0);
    for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;
    applyVol();
    return ctx;
  }

  function applyVol() {
    if (!ctx) return;
    const t = ctx.currentTime;
    master.gain.setTargetAtTime(S.muted ? 0 : S.master, t, .02);
    sfxBus.gain.setTargetAtTime(S.sfx, t, .02);
    musBus.gain.setTargetAtTime(S.music * .55, t, .02);
  }

  /* ---------- low level: tones and noise ---------- */
  function out(g, o) {
    let n = g;
    if (pan && ctx.createStereoPanner) { const p = ctx.createStereoPanner(); p.pan.value = pan; g.connect(p); n = p; }
    n.connect(o.bus || sfxBus);
    if (o.rev) { const s = ctx.createGain(); s.gain.value = o.rev; g.connect(s); s.connect(revIn); }
  }
  function envelope(g, t, d, a, v, sus) {
    g.gain.setValueAtTime(.0001, t);
    g.gain.linearRampToValueAtTime(v, t + a);
    if (sus) g.gain.setValueAtTime(v, Math.max(t + a, t + d * sus));
    g.gain.exponentialRampToValueAtTime(.0001, t + d);
  }
  function tone(o) {
    const t = o.t, d = o.dur, osc = ctx.createOscillator(), g = ctx.createGain();
    osc.type = o.type || 'sine';
    osc.frequency.setValueAtTime(o.f, t);
    if (o.to) osc.frequency.exponentialRampToValueAtTime(Math.max(20, o.to), t + d);
    if (o.det) osc.detune.value = o.det;
    envelope(g, t, d, o.a ?? .005, o.vol ?? .25, o.sus);
    let n = osc;
    if (o.lp) {
      const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.setValueAtTime(o.lp, t);
      if (o.lpTo) f.frequency.exponentialRampToValueAtTime(o.lpTo, t + d);
      n.connect(f); n = f;
    }
    n.connect(g);
    if (o.vib) {
      const l = ctx.createOscillator(), lg = ctx.createGain();
      l.frequency.value = o.vib[0]; lg.gain.value = o.vib[1];
      l.connect(lg); lg.connect(osc.frequency); l.start(t); l.stop(t + d + .05);
    }
    out(g, o);
    osc.start(t); osc.stop(t + d + .05);
  }
  function noise(o) {
    const t = o.t, d = o.dur, src = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    src.buffer = noiseBuf; src.loop = true;
    f.type = o.ft || 'bandpass'; f.Q.value = o.q ?? 1;
    f.frequency.setValueAtTime(o.f, t);
    if (o.to) f.frequency.exponentialRampToValueAtTime(Math.max(20, o.to), t + d);
    envelope(g, t, d, o.a ?? .004, o.vol ?? .25, o.sus);
    src.connect(f); f.connect(g); out(g, o);
    src.start(t, Math.random() * 1.5); src.stop(t + d + .05);
  }

  /* ---------- building blocks ---------- */
  const thump = (t, v = 1, f = 150) => {
    tone({ t, f, to: 38, dur: .22, vol: .55 * v, lp: 900 });
    noise({ t, dur: .12, ft: 'lowpass', f: 700, vol: .35 * v });
  };
  const crack = (t, v = 1) => noise({ t, dur: .09, ft: 'highpass', f: 2500, vol: .3 * v });
  const whoosh = (t, d = .3, f0 = 500, f1 = 3000, v = 1) => noise({ t, dur: d, f: f0, to: f1, q: .8, a: d * .45, vol: .28 * v });
  const impact = (t, p = 1) => {
    thump(t, p, Math.max(70, 170 - p * 25));
    crack(t, p * .8);
    noise({ t, dur: .16, f: 1400, q: .7, vol: .18 * p });
  };
  const slash = (t, v = 1) => {
    noise({ t, dur: .16, ft: 'highpass', f: 2500, to: 8000, a: .01, vol: .3 * v });
    tone({ t, f: 2800, to: 6000, dur: .12, type: 'triangle', vol: .08 * v });
  };
  function waterStream(t, d, v = 1) {
    noise({ t, dur: d, f: 1800, to: 1100, q: 1.2, a: .08, sus: .7, vol: .22 * v });
    for (let x = 0; x < d; x += .045) tone({ t: t + x, f: rnd(500, 1100), to: rnd(1200, 2200), dur: .05, vol: .07 * v });
  }
  function fireStream(t, d, v = 1) {
    noise({ t, dur: d, ft: 'lowpass', f: 900, to: 500, q: .5, a: .1, sus: .75, vol: .38 * v });
    noise({ t, dur: d, f: 2500, q: .6, a: .12, sus: .7, vol: .12 * v });
    for (let x = 0; x < d; x += .07) noise({ t: t + x, dur: .03, ft: 'highpass', f: rnd(3000, 6000), vol: .1 * v });
  }
  function zap(t, d = .5, v = 1) {
    for (let x = 0; x < d; x += .025) tone({ t: t + x, f: rnd(250, 2600), to: rnd(300, 3500), dur: .03, type: 'sawtooth', vol: .09 * v });
    noise({ t, dur: d, ft: 'highpass', f: 3500, a: .02, sus: .6, vol: .2 * v });
  }
  function thunderStrike(t, v = 1) {
    noise({ t, dur: .12, ft: 'highpass', f: 1500, vol: .55 * v });
    zap(t, .6, v);
    noise({ t: t + .08, dur: 1.4, ft: 'lowpass', f: 400, to: 60, a: .1, vol: .55 * v });
    tone({ t, f: 90, to: 35, dur: .8, vol: .45 * v, lp: 300 });
  }
  function beam(t, charge, d, f0, f1, v = 1, type = 'sawtooth') {
    tone({ t, f: f0 * .4, to: f0 * 1.6, dur: charge, vol: .12 * v, a: charge * .8 });
    const s = t + charge;
    tone({ t: s, f: f0, to: f1, dur: d, type, vol: .16 * v, sus: .8, lp: 3000, vib: [18, f0 * .03] });
    tone({ t: s, f: f0 * 1.005, to: f1 * 1.005, dur: d, type: 'square', vol: .06 * v, sus: .8, lp: 2400 });
    noise({ t: s, dur: d, f: 2200, q: .7, a: .05, sus: .8, vol: .16 * v });
  }
  function boom(t, v = 1) {
    noise({ t, dur: 1.3, ft: 'lowpass', f: 3500, to: 80, q: .4, vol: .75 * v });
    tone({ t, f: 110, to: 28, dur: 1, vol: .7 * v, lp: 400 });
    noise({ t, dur: .15, ft: 'highpass', f: 1200, vol: .5 * v });
  }
  function rumble(t, d, v = 1) {
    noise({ t, dur: d, ft: 'lowpass', f: 160, q: .5, a: d * .2, sus: .7, vol: .8 * v });
    tone({ t, f: 48, dur: d, vol: .45 * v, a: d * .2, sus: .7, vib: [9, 8] });
  }
  function rocks(t, n = 4, gap = .11, v = 1) {
    for (let i = 0; i < n; i++) {
      const x = t + i * gap + rnd(0, .04);
      thump(x, .8 * v, 120);
      noise({ t: x, dur: .18, ft: 'lowpass', f: 1200, to: 300, vol: .3 * v });
    }
  }
  const arp = (t, notes, step, o = {}) => notes.forEach((m, i) =>
    tone({ t: t + i * step, f: mtof(m), dur: o.dur ?? .18, type: o.type || 'square', vol: o.vol ?? .1, lp: o.lp || 3500, rev: o.rev || 0, a: .008 }));
  const sparkle = (t, v = 1, base = 1200, n = 5) => {
    for (let i = 0; i < n; i++) tone({ t: t + i * .06, f: base * Math.pow(1.26, i), dur: .22, vol: .1 * v, rev: .5, type: 'triangle' });
  };
  const glassPing = (t, v = 1, n = 4) => {
    for (let i = 0; i < n; i++) tone({ t: t + i * .05 + rnd(0, .03), f: rnd(2200, 5200), dur: .35, vol: .09 * v, rev: .6 });
    noise({ t, dur: .2, ft: 'highpass', f: 4500, vol: .18 * v });
  };
  const bubbles = (t, n, gap, f = 400, v = 1) => {
    for (let i = 0; i < n; i++) tone({ t: t + i * gap, f: f * rnd(.8, 1.3), to: f * rnd(2, 2.8), dur: .09, vol: .12 * v, rev: .2 });
  };
  const gurgle = (t, d, v = 1) => {
    bubbles(t, Math.round(d / .05), .05, 160, v);
    noise({ t, dur: d, ft: 'lowpass', f: 500, q: .6, a: .1, sus: .7, vol: .15 * v });
  };
  const powder = (t, v = 1, f = 3500) => noise({ t, dur: .9, f, q: .6, a: .3, sus: .5, vol: .2 * v });
  const growl = (t, d = .7, f = 95, v = 1) => {
    tone({ t, f, to: f * .75, dur: d, type: 'sawtooth', vol: .3 * v, a: .05, sus: .6, lp: 700, lpTo: 350, vib: [28, f * .15] });
    noise({ t, dur: d, f: 600, q: 2, a: .05, sus: .6, vol: .08 * v });
  };
  const screech = (t, v = 1) => {
    tone({ t, f: 1900, to: 2700, dur: .7, type: 'sawtooth', vol: .1 * v, a: .03, sus: .7, vib: [38, 160], lp: 5000 });
    noise({ t, dur: .7, ft: 'highpass', f: 3000, a: .05, sus: .7, vol: .08 * v });
  };
  const pings = (t, v = 1) => { for (let i = 0; i < 4; i++) tone({ t: t + i * .15, f: 1500, to: 2600, dur: .22, vol: .1 * v, vib: [30, 90], rev: .4 }); };
  const sing = (t, v = 1) => [659, 784, 988, 784, 880].forEach((f, i) => tone({ t: t + i * .17, f, dur: .3, vol: .14 * v, vib: [6, 8], rev: .5, a: .03 }));
  const spiral = (t, d = 1, v = 1) => {
    tone({ t, f: 1100, to: 220, dur: d, vol: .16 * v, vib: [10, 40], rev: .6, a: .05 });
    tone({ t, f: 1110, to: 225, dur: d, vol: .1 * v, type: 'triangle', vib: [9, 30] });
  };
  const up = (t, v = 1) => arp(t, [72, 76, 79, 84], .06, { vol: .1 * v, rev: .25 });
  const down = (t, v = 1) => arp(t, [79, 74, 70, 65], .07, { vol: .1 * v, type: 'sawtooth', lp: 1800 });
  const chime = t => arp(t, [72, 76, 79, 84, 88], .08, { type: 'sine', vol: .16, rev: .5, dur: .35 });

  /* ---------- battle events ---------- */
  function release(t) {
    tone({ t, f: 260, to: 900, dur: .1, vol: .25 });
    noise({ t, dur: .12, ft: 'highpass', f: 2000, vol: .25 });
    whoosh(t + .05, .3, 800, 4500, .7);
    sparkle(t + .1, .8, 1500, 6);
  }
  function recall(t) {
    noise({ t, dur: .3, f: 4000, to: 500, q: .8, a: .02, vol: .3 });
    tone({ t, f: 900, to: 200, dur: .25, vol: .18 });
  }
  function faintSnd(t) {
    tone({ t, f: 500, to: 70, dur: .7, type: 'sawtooth', vol: .2, lp: 1500, lpTo: 200 });
    noise({ t: t + .55, dur: .2, ft: 'lowpass', f: 500, vol: .3 });
    thump(t + .6, .8, 100);
  }
  function statusSnd(t, code) {
    if (code === 'par') { zap(t, .35, .8); tone({ t, f: 120, dur: .35, type: 'square', vol: .08, lp: 600 }); }
    else if (code === 'brn') { fireStream(t, .5, .7); noise({ t: t + .1, dur: .4, ft: 'highpass', f: 5000, vol: .1 }); }
    else if (code === 'psn' || code === 'tox') gurgle(t, .5, .9);
    else if (code === 'slp') arp(t, [76, 72, 69, 64], .22, { type: 'triangle', vol: .13, dur: .4, rev: .5 });
    else if (code === 'frz') { glassPing(t, 1, 5); noise({ t, dur: .3, ft: 'highpass', f: 3000, vol: .12 }); }
    else if (code === 'conf') { tone({ t, f: 500, dur: .5, vol: .14, vib: [7, 90], rev: .4 }); tone({ t: t + .3, f: 650, dur: .5, vol: .1, vib: [8, 110], rev: .4 }); }
    else { arp(t, [76, 83], .08, { type: 'sine', vol: .12, rev: .3 }); } // cured
  }
  function accent(t, eff) {
    if (eff === 'super') { thump(t, 1.2, 130); tone({ t, f: 900, to: 2000, dur: .16, type: 'square', vol: .09, lp: 4000 }); glassPing(t + .04, .5, 2); }
    else if (eff === 'weak') tone({ t, f: 140, to: 70, dur: .2, vol: .3, lp: 400 });
    else if (eff === 'crit') { crack(t, 1.2); tone({ t, f: 2600, to: 800, dur: .14, type: 'sawtooth', vol: .1, lp: 5000 }); thump(t, 1, 140); }
    else if (eff === 'none') noise({ t, dur: .3, ft: 'lowpass', f: 500, to: 150, vol: .2 });
  }
  function win() {
    const t = T();
    [[72, 0, .12], [76, .12, .12], [79, .24, .12], [84, .36, .3], [79, .7, .12], [84, .82, .12], [88, .94, .7]].forEach(([m, dt, d]) => {
      tone({ t: t + dt, f: mtof(m), dur: d + .1, type: 'square', vol: .11, lp: 3000, rev: .3, sus: .6 });
      tone({ t: t + dt, f: mtof(m - 12), dur: d + .1, type: 'triangle', vol: .13 });
    });
    [72, 76, 79].forEach(m => tone({ t: t + .94, f: mtof(m), dur: 1.2, type: 'triangle', vol: .08, rev: .4 }));
  }
  function lose() {
    const t = T();
    [[69, 0, .35], [65, .4, .35], [62, .8, .35], [57, 1.2, 1.1]].forEach(([m, dt, d]) => {
      tone({ t: t + dt, f: mtof(m), dur: d + .2, type: 'sawtooth', vol: .09, lp: 1200, rev: .4, sus: .5 });
      tone({ t: t + dt, f: mtof(m - 12), dur: d + .2, type: 'triangle', vol: .12 });
    });
  }

  /* ---------- one sound per move (returns when the hit lands, in seconds) ---------- */
  const at = (h, fn) => t => { fn(t); return h; };

  const dash = (big, ms = 760, extra) => t => {
    const w = ms * .2 / 1000, h = ms * .42 / 1000;
    whoosh(t + w, h - w, 400, 2400, .9);
    impact(t + h, big ? 1.6 : 1);
    if (extra) extra(t + h);
    return h;
  };
  const punch = (n, o = {}) => t => {
    for (let i = 0; i < n; i++) {
      whoosh(t + .15 + i * .22, .1, 700, 3500, .7);
      impact(t + .34 + i * .22, o.big && i === n - 1 ? 1.7 : .9);
      if (o.fx) o.fx(t + .34 + i * .22);
    }
    return .34 + (n - 1) * .22;
  };
  const claw = (sets, n) => t => {
    whoosh(t + .04, .18, 500, 2500, .6);
    for (let k = 0; k < sets; k++) {
      for (let j = 0; j < n; j++) slash(t + .19 + k * .14 + j * .05, .9);
      impact(t + .26 + k * .14, .55);
    }
    return .26 + (sets - 1) * .14;
  };
  const needles = n => at(.3, t => {
    for (let i = 0; i < n; i++) {
      tone({ t: t + .05 + i * .06, f: 2400, to: 1500, dur: .06, vol: .1, type: 'triangle' });
      tone({ t: t + .3 + i * .06, f: 900, to: 400, dur: .05, vol: .1, type: 'square', lp: 2000 });
    }
  });
  const orb = (f, type, extra) => at(.46, t => {
    tone({ t, f, to: f * 2.2, dur: .46, type, vol: .1, lp: 1400, rev: .4, vib: [10, 20] });
    impact(t + .46, 1.2);
    if (extra) extra(t + .46);
  });
  const drain = at(.8, t => { for (let i = 0; i < 14; i++) tone({ t: t + .05 + i * .055, f: 400 + i * 60, dur: .12, vol: .08, rev: .3 }); });
  const buff = at(null, t => { tone({ t, f: 1800, to: 1200, dur: .25, type: 'triangle', vol: .08, rev: .5 }); up(t + .05, .8); });
  const shield = t => { tone({ t, f: 300, to: 900, dur: .5, vol: .14, rev: .5, a: .1 }); sparkle(t + .3, .6, 1400, 4); };

  const M = {
    // streams and beams
    'water-gun': at(.4, t => waterStream(t + .05, .95, .9)),
    'bubble': at(.6, t => bubbles(t + .1, 8, .09, 420, 1.1)),
    'bubblebeam': at(.5, t => { bubbles(t + .05, 14, .055, 380); waterStream(t + .3, .6, .4); }),
    'hydro-pump': at(.35, t => { waterStream(t + .05, 1.15, 1.4); thump(t + .35, 1.3); rumble(t + .35, .8, .5); }),
    'flamethrower': at(.4, t => fireStream(t + .05, 1.05)),
    'ember': at(.45, t => fireStream(t + .05, .6, .7)),
    'fire-blast': at(1, t => { fireStream(t + .05, .8); boom(t + 1, .7); }),
    'acid': at(.4, t => gurgle(t + .05, .9)),
    'poison-sting': needles(4), 'pin-missile': needles(9), 'twineedle': needles(6),
    'sand-attack': at(.5, t => powder(t + .05, 1, 2500)),
    'string-shot': at(.4, t => noise({ t: t + .05, dur: .6, ft: 'highpass', f: 5000, a: .1, sus: .6, vol: .12 })),
    'leech-seed': at(.5, t => bubbles(t + .05, 4, .12, 500)),
    'hyper-beam': at(.6, t => { beam(t, .45, 1, 240, 120, 1.3); impact(t + .6, 1.6); }),
    'ice-beam': at(.6, t => { beam(t, .45, .8, 1400, 2400, .8, 'triangle'); glassPing(t + .6, .8); glassPing(t + 1, .8); }),
    'psybeam': at(.6, t => beam(t, .45, .8, 500, 1100, .9, 'sine')),
    'aurora-beam': at(.6, t => { beam(t, .45, .8, 700, 1700, .8, 'triangle'); sparkle(t + .7, .6, 1500, 5); }),
    'signal-beam': at(.6, t => beam(t, .45, .8, 900, 600, .9, 'square')),
    // electric
    'thundershock': at(.3, t => { zap(t + .05, .45); impact(t + .3, .6); }),
    'thunderbolt': at(.2, t => { zap(t + .05, .5); thunderStrike(t + .15, .9); }),
    'thunder': at(.05, t => { thunderStrike(t + .03, 1.3); thunderStrike(t + .14, .8); }),
    'thunder-wave': at(.55, t => {
      for (let i = 0; i < 3; i++) tone({ t: t + i * .15, f: 600, to: 1300, dur: .25, vol: .12, vib: [20, 60] });
      zap(t + .5, .4);
    }),
    // dashes
    'tackle': dash(false), 'body-slam': dash(true), 'take-down': dash(true), 'double-edge': dash(true),
    'headbutt': dash(true), 'slam': dash(true), 'strength': dash(true), 'rage': dash(true),
    'quick-attack': at(.22, t => { whoosh(t, .2, 900, 6000, 1); impact(t + .22, 1); }),
    'horn-attack': dash(false, 760, x => tone({ t: x, f: 1800, to: 900, dur: .15, type: 'triangle', vol: .08 })),
    'peck': dash(false, 600), 'fury-attack': dash(false, 560),
    'drill-peck': dash(true, 600, x => tone({ t: x - .2, f: 700, to: 1300, dur: .3, type: 'sawtooth', vol: .07, vib: [30, 80], lp: 2500 })),
    // punches and kicks
    'fire-punch': punch(1, { fx: x => fireStream(x - .1, .35, .6) }),
    'thunder-punch': punch(1, { fx: x => zap(x - .05, .3, .8) }),
    'ice-punch': punch(1, { fx: x => glassPing(x, .8) }),
    'mega-punch': punch(1, { big: 1 }), 'comet-punch': punch(4), 'double-slap': punch(3),
    'mega-kick': punch(1, { big: 1 }), 'double-kick': punch(2), 'jump-kick': punch(1, { big: 1 }),
    'low-kick': punch(1), 'rolling-kick': punch(1), 'submission': punch(2),
    // claws, whips, wings
    'karate-chop': claw(1, 1), 'scratch': claw(1, 3), 'slash': claw(2, 3), 'cut': claw(1, 1),
    'fury-swipes': claw(3, 3), 'wing-attack': claw(2, 2),
    'metal-claw': at(.26, t => { claw(1, 3)(t); tone({ t: t + .2, f: 3200, dur: .4, type: 'triangle', vol: .07, rev: .5 }); }),
    'vine-whip': at(.64, t => {
      for (let k = 0; k < 2; k++) {
        whoosh(t + k * .38 + .05, .22, 1500, 5000, .7); crack(t + k * .38 + .26, .8); impact(t + k * .38 + .26, .6);
      }
    }),
    'razor-leaf': at(.5, t => {
      for (let i = 0; i < 8; i++) whoosh(t + .05 + i * .06, .18, 2500, 6000, .4);
      slash(t + .45, .8); impact(t + .5, .6);
    }),
    // big and field moves
    'seismic-toss': at(1.92, t => {
      thump(t + .42, .9); crack(t + .42, .6);
      for (let k = 0; k < 3; k++) whoosh(t + .6 + k * .36, .34, 300 + k * 250, 1600 + k * 700, 1);
      whoosh(t + 1.65, .27, 800, 4000, 1.1);
      impact(t + 1.92, 2.4); rumble(t + 1.92, .8, .8);
      noise({ t: t + 1.92, dur: .5, ft: 'lowpass', f: 1500, to: 200, vol: .4 });
    }),
    'surf': at(.6, t => {
      noise({ t, dur: 1.2, f: 300, to: 1800, q: .6, a: .6, vol: .45 });
      noise({ t: t + .5, dur: .9, ft: 'lowpass', f: 3000, to: 250, vol: .55 });
      thump(t + .55, 1.2); waterStream(t + .55, .5, .8);
    }),
    'earthquake': at(.3, t => {
      rumble(t, 1.3, 1);
      [.2, .5, .8, 1.1].forEach(x => thump(t + x, 1, 90));
      rocks(t + .2, 6, .15, .5);
    }),
    'rock-slide': at(.5, t => { rumble(t + .3, .9, .5); rocks(t + .5, 7, .11); }),
    'rock-throw': at(.5, t => rocks(t + .5, 3, .11)),
    'blizzard': at(.5, t => {
      noise({ t, dur: 1.6, f: 900, to: 2500, q: .7, a: .5, sus: .6, vol: .4 });
      for (let i = 0; i < 6; i++) { glassPing(t + .5 + i * .11, .4, 2); thump(t + .55 + i * .11, .6, 110); }
    }),
    'explosion': at(.45, t => { tone({ t, f: 200, to: 1200, dur: .45, vol: .15, a: .35 }); boom(t + .45, 1.2); }),
    'self-destruct': at(.45, t => { tone({ t, f: 200, to: 1200, dur: .45, vol: .15, a: .35 }); boom(t + .45, 1.2); }),
    'psychic': at(1.1, t => {
      spiral(t, 1.1);
      for (let i = 0; i < 4; i++) tone({ t: t + i * .2, f: 700 + i * 80, dur: .3, vol: .1, rev: .5 });
      impact(t + 1.1, 1.2);
    }),
    'confusion': at(.9, t => { spiral(t, .9, .7); impact(t + .9, .6); }),
    'mega-drain': drain, 'absorb': drain, 'giga-drain': drain, 'leech-life': drain,
    'night-shade': orb(180, 'sine'),
    'lick': orb(300, 'sine', x => bubbles(x - .3, 4, .06, 300)),
    'dragon-rage': orb(120, 'sawtooth', x => { growl(x - .3, .5, 80, .8); boom(x, .5); }),
    'confuse-ray': at(.5, t => { spiral(t, .6, .8); impact(t + .5, .8); }),
    // status moves
    'growl': t => growl(t + .02),
    'screech': t => screech(t + .02),
    'supersonic': t => pings(t + .02),
    'sing': t => sing(t + .1),
    'sleep-powder': t => { powder(t + .05, 1, 3200); arp(t + .4, [76, 72, 69, 64], .2, { type: 'triangle', vol: .1, dur: .4, rev: .5 }); },
    'stun-spore': t => { powder(t + .05, 1, 3500); zap(t + .5, .3, .5); },
    'poison-powder': t => { powder(t + .05, 1, 3000); gurgle(t + .4, .4, .6); },
    'spore': t => { powder(t + .05, 1.3, 2800); sparkle(t + .4, .5, 900, 5); },
    'smokescreen': t => noise({ t: t + .05, dur: .8, ft: 'lowpass', f: 900, q: .5, a: .25, sus: .5, vol: .3 }),
    'hypnosis': t => spiral(t + .05, 1.1, 1),
    'toxic': t => gurgle(t + .05, .8),
    'swords-dance': t => { slash(t, .8); slash(t + .15, .8); slash(t + .3, .8); up(t + .5, .8); },
    'agility': t => { for (let i = 0; i < 3; i++) whoosh(t + i * .1, .2, 1200, 6000, .7); up(t + .3, .7); },
    'double-team': t => { for (let i = 0; i < 4; i++) whoosh(t + i * .09, .15, 800 + i * 300, 4000, .5); },
    'reflect': shield, 'light-screen': shield,
    'harden': buff, 'defense-curl': buff, 'withdraw': buff, 'barrier': buff, 'acid-armor': buff,
    'growth': buff, 'sharpen': buff, 'meditate': buff, 'amnesia': buff, 'minimize': buff,
    _generic: t => sparkle(t + .05, .6, 900, 4)
  };
  M['thunder-shock'] = M.thundershock;   // PokéAPI spellings
  M['bubble-beam'] = M.bubblebeam;

  const TYPE = {
    normal: M.tackle, fighting: M['mega-punch'], flying: M['wing-attack'], poison: M.acid,
    ground: at(.3, t => { rumble(t, .7, .8); thump(t + .25, 1.3); rocks(t + .2, 3, .12, .6); }),
    rock: M['rock-throw'], bug: needles(7), ghost: M['night-shade'], steel: M['metal-claw'],
    fire: M.ember, water: M['water-gun'], grass: M['razor-leaf'], electric: M.thundershock,
    psychic: M.confusion, ice: M['ice-beam'], dragon: M['dragon-rage'], dark: M['night-shade']
  };

  /* ---------- Pokémon cries ---------- */
  function cry(id, faint) {
    if (!id || !S.cries || !on()) return;
    try {
      const a = new Audio(`https://raw.githubusercontent.com/PokeAPI/cries/main/cries/pokemon/latest/${id}.ogg`);
      a.volume = Math.min(1, S.master * S.sfx * .8);
      if (faint) { a.playbackRate = .72; a.preservesPitch = false; a.mozPreservesPitch = false; a.webkitPreservesPitch = false; }
      a.play().catch(() => {});
    } catch (e) {}
  }

  /* ---------- background music: an original 8-bar loop ---------- */
  const BPM = 152, STEP = 60 / BPM / 4;
  const BARS = [
    { r: 45, c: [0, 3, 7], m: [[0, 76, 3], [3, 76, 1], [4, 74, 2], [6, 72, 2], [8, 76, 3], [11, 76, 1], [12, 79, 2], [14, 76, 2]] },
    { r: 45, c: [0, 3, 7], m: [[0, 81, 3], [3, 79, 1], [4, 76, 2], [6, 74, 2], [8, 72, 4], [12, 69, 2], [14, 72, 2]] },
    { r: 41, c: [0, 4, 7], m: [[0, 77, 3], [3, 77, 1], [4, 76, 2], [6, 72, 2], [8, 77, 3], [11, 77, 1], [12, 81, 2], [14, 77, 2]] },
    { r: 43, c: [0, 4, 7], m: [[0, 79, 2], [2, 74, 2], [4, 71, 2], [6, 74, 2], [8, 79, 4], [12, 83, 2], [14, 81, 2]] },
    { r: 45, c: [0, 3, 7], m: [[0, 76, 3], [3, 76, 1], [4, 74, 2], [6, 72, 2], [8, 76, 3], [11, 76, 1], [12, 81, 2], [14, 79, 2]] },
    { r: 48, c: [0, 4, 7], m: [[0, 79, 3], [3, 76, 1], [4, 79, 2], [6, 84, 2], [8, 83, 3], [11, 79, 1], [12, 76, 2], [14, 72, 2]] },
    { r: 50, c: [0, 3, 7], m: [[0, 77, 3], [3, 74, 1], [4, 77, 2], [6, 81, 2], [8, 79, 3], [11, 77, 1], [12, 74, 2], [14, 77, 2]] },
    { r: 40, c: [0, 4, 7], m: [[0, 76, 2], [2, 80, 2], [4, 83, 2], [6, 80, 2], [8, 76, 4], [12, 80, 2], [14, 83, 2]] }
  ];
  const mus = { timer: null, next: 0, step: 0, gain: null, wanted: false };

  function playStep(i, t) {
    const bar = BARS[(i >> 4) % 8], s = i & 15, B = mus.gain, odd = (i >> 4) % 2;
    // drums
    if (s === 0 || s === 8 || (s === 10 && odd)) tone({ t, f: 160, to: 42, dur: .16, vol: .55, bus: B, lp: 500 });
    if (s === 4 || s === 12) {
      noise({ t, dur: .14, f: 1900, q: .6, vol: .22, bus: B });
      tone({ t, f: 220, to: 140, dur: .09, type: 'triangle', vol: .14, bus: B });
    }
    if (s % 2 === 0) noise({ t, dur: s === 14 ? .1 : .04, ft: 'highpass', f: 7500, vol: s === 14 ? .09 : .06, bus: B });
    // bass
    if (s % 2 === 0) tone({ t, f: mtof(bar.r + (s % 8 === 6 ? 12 : 0)), dur: STEP * 1.8, type: 'sawtooth', vol: .15, lp: 700, bus: B });
    // pad (one chord per bar)
    if (s === 0) bar.c.forEach(iv => tone({ t, f: mtof(bar.r + 12 + iv), dur: STEP * 16, type: 'triangle', vol: .045, a: .25, sus: .8, bus: B }));
    // sparkly arpeggio
    if (s % 2 === 1) tone({ t, f: mtof(bar.r + 24 + bar.c[(s >> 1) % 3]), dur: STEP, type: 'square', vol: .022, lp: 2500, bus: B });
    // melody
    for (const [st, m, len] of bar.m) {
      if (st !== s) continue;
      const d = len * STEP * .95 + .05;
      tone({ t, f: mtof(m), dur: d, type: 'square', vol: .06, lp: 3200, sus: .7, a: .008, vib: [5.5, 3], bus: B });
      tone({ t, f: mtof(m - 12), dur: d, type: 'triangle', vol: .06, sus: .7, bus: B });
    }
  }
  function musicTick() {
    if (!ctx || ctx.state !== 'running' || document.hidden) return;
    if (mus.next < ctx.currentTime - .3) mus.next = ctx.currentTime + .05;
    while (mus.next < ctx.currentTime + .25) {
      playStep(mus.step, mus.next);
      mus.next += STEP; mus.step = (mus.step + 1) % 128;
    }
  }
  function startMusic() {
    if (mus.timer || !init()) return;
    mus.gain = ctx.createGain(); mus.gain.connect(musBus);
    mus.next = ctx.currentTime + .15; mus.step = 0;
    mus.timer = setInterval(musicTick, 60);
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
  }
  function stopMusic() {
    if (!mus.timer) return;
    clearInterval(mus.timer); mus.timer = null;
    const g = mus.gain;
    if (g && ctx) { g.gain.setTargetAtTime(0, ctx.currentTime, .12); setTimeout(() => { try { g.disconnect(); } catch (e) {} }, 2500); }
  }

  /* ---------- public API ---------- */
  const guard = fn => (...a) => { try { if (on()) return fn(...a); } catch (e) { console.error('SFX', e); pan = 0; } };
  const api = {
    move: guard((side, name, type, atk, miss, eff) => {
      const t = T(); pan = sideOf(side === 'me' ? 'opp' : 'me');
      try {
        if (miss && atk) return whoosh(t + .15, .35, 700, 2000, .6);
        const fn = M[name] || (atk ? (TYPE[type] || TYPE.normal) : M._generic);
        const h = fn(t);
        if (eff && atk && typeof h === 'number') accent(t + h, eff);
      } finally { pan = 0; }
    }),
    hurt: guard(side => {
      pan = sideOf(side);
      try { const t = T(); tone({ t, f: 220, to: 110, dur: .12, vol: .2, lp: 800 }); noise({ t, dur: .1, f: 900, vol: .12 }); } finally { pan = 0; }
    }),
    send: guard((side, id, withdrew) => {
      pan = sideOf(side);
      try {
        const t = T();
        if (withdrew) { recall(t); release(t + .35); } else release(t);
        setTimeout(() => cry(id), withdrew ? 600 : 300);
      } finally { pan = 0; }
    }),
    faint: guard((side, id) => { pan = sideOf(side); try { faintSnd(T()); cry(id, true); } finally { pan = 0; } }),
    status: guard((side, code) => { pan = sideOf(side); try { statusSnd(T(), code); } finally { pan = 0; } }),
    stat: guard((side, dir) => { pan = sideOf(side); try { if (dir === 'up') up(T()); else down(T()); } finally { pan = 0; } }),
    heal: guard(side => { pan = sideOf(side); try { chime(T()); } finally { pan = 0; } }),
    lowHp: guard(() => { const t = T(); [0, .13].forEach(d => tone({ t: t + d, f: 1100, dur: .07, type: 'square', vol: .07 })); }),
    start: guard(() => { const t = T(); whoosh(t, .5, 300, 4000, 1.1); thump(t + .5, 1.2); }),
    win: guard(win),
    lose: guard(lose),
    ui: guard(kind => {
      const t = T();
      if (kind === 'back') tone({ t, f: 600, to: 400, dur: .07, type: 'square', vol: .06 });
      else if (kind === 'error') tone({ t, f: 150, dur: .15, type: 'square', vol: .08 });
      else tone({ t, f: 900, dur: .05, type: 'square', vol: .06 });
    }),
    music: flag => { try { mus.wanted = !!flag; if (flag) startMusic(); else stopMusic(); } catch (e) { console.error('SFX', e); } },
    cry,
    // preview from the console: SFX.test('flamethrower')
    test: (name, type = 'normal', atk = true, eff = null) => { unlock(); setTimeout(() => api.move('me', name, type, atk, false, eff), 200); },
    demo: () => {
      unlock();
      const L = [['water-gun', 'water'], ['flamethrower', 'fire'], ['thunderbolt', 'electric'], ['seismic-toss', 'fighting'], ['surf', 'water'],
        ['earthquake', 'ground'], ['hyper-beam', 'normal'], ['explosion', 'normal'], ['psychic', 'psychic'], ['scratch', 'normal'],
        ['tackle', 'normal'], ['fire-punch', 'fire'], ['growl', 'normal', false], ['sleep-powder', 'grass', false], ['swords-dance', 'normal', false]];
      L.forEach(([n, ty, atk], i) => setTimeout(() => { console.log('sound:', n); api.move('me', n, ty, atk !== false); }, 300 + i * 2800));
    }
  };

  /* ---------- unlock audio on first click, pause when the tab is hidden ---------- */
  function unlock() {
    init();
    if (ctx && ctx.state === 'suspended') ctx.resume().catch(() => {});
  }
  ['pointerdown', 'keydown', 'touchend'].forEach(ev => document.addEventListener(ev, unlock, { passive: true }));
  document.addEventListener('visibilitychange', () => {
    if (!ctx) return;
    if (document.hidden) ctx.suspend().catch(() => {}); else ctx.resume().catch(() => {});
  });

  // menu click sounds
  document.addEventListener('click', e => {
    const el = e.target.closest && e.target.closest('button, .card, .slot');
    if (!el || el.closest('#sndPanel') || el.classList.contains('sndToggle')) return;
    api.ui(['btnBackMoves', 'btnBackTeam', 'edCancel'].includes(el.id) ? 'back' : 'click');
  }, true);

  /* ---------- the sound settings panel ---------- */
  (function bindUI() {
    const $s = id => document.getElementById(id), panel = $s('sndPanel');
    if (!panel) return;
    const icon = () => document.querySelectorAll('.sndToggle').forEach(b => { b.textContent = (S.muted || S.master === 0) ? '🔇' : '🔊'; });
    document.querySelectorAll('.sndToggle').forEach(b => { b.onclick = ev => { ev.stopPropagation(); panel.classList.toggle('hidden'); }; });
    document.addEventListener('click', e => { if (!panel.contains(e.target) && !e.target.closest('.sndToggle')) panel.classList.add('hidden'); });
    $s('sndMute').checked = S.muted; $s('sndCries').checked = S.cries;
    $s('sndMaster').value = S.master * 100; $s('sndMusic').value = S.music * 100; $s('sndSfx').value = S.sfx * 100;
    $s('sndMute').onchange = e => { S.muted = e.target.checked; applyVol(); save(); icon(); };
    $s('sndCries').onchange = e => { S.cries = e.target.checked; save(); };
    $s('sndMaster').oninput = e => { S.master = e.target.value / 100; applyVol(); save(); icon(); };
    $s('sndMusic').oninput = e => { S.music = e.target.value / 100; applyVol(); save(); };
    $s('sndSfx').oninput = e => { S.sfx = e.target.value / 100; applyVol(); save(); };
    icon();
  })();

  return api;
})();