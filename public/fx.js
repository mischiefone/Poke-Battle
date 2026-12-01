/* ===== Pokébattle animation engine ===== */
const FX = (() => {
  const $f = id => document.getElementById(id);
  const NS = 'http://www.w3.org/2000/svg';
  const rnd = (a, b) => a + Math.random() * (b - a);
  const pick = a => a[Math.floor(Math.random() * a.length)];
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const deg = r => r * 180 / Math.PI;

  let U = 9.6, FH = 44; // U = pixels per "em" (1em = 1% of the field width), FH = field height in em
  const field = () => $f('field'), layer = () => $f('fx'), spr = s => $f(s + 'Sprite');
  const tr = (x, y) => `${x * U}px ${y * U}px`;
  function measure() {
    U = field().clientWidth / 100;
    FH = field().clientHeight / U;
    layer().style.fontSize = U + 'px';
  }
  const centre = s => (s === 'me' ? { x: 23, y: FH * 0.66 } : { x: 75, y: FH * 0.28 });
  const feet = s => { const c = centre(s); return { x: c.x, y: c.y + (s === 'me' ? 11 : 9) }; };

  function context(from, to) {
    const A = centre(from), D = centre(to);
    const vec = { x: D.x - A.x, y: D.y - A.y };
    const len = Math.hypot(vec.x, vec.y);
    const dir = { x: vec.x / len, y: vec.y / len };
    return { a: from, d: to, A, D, vec, len, dir, mouth: { x: A.x + dir.x * 8, y: A.y - 3 } };
  }

  /* ---------- low level helpers ---------- */
  function mk(o) {
    const w = o.w ?? 2, h = o.h ?? w;
    const d = document.createElement('div');
    d.style.cssText = `position:absolute;left:${o.x - w / 2}em;top:${o.y - h / 2}em;width:${w}em;height:${h}em;` +
      `background:${o.bg || 'none'};border-radius:${o.r ?? '50%'};opacity:0;pointer-events:none;will-change:transform,opacity;${o.css || ''}`;
    if (o.html) d.innerHTML = o.html;
    layer().appendChild(d);
    return d;
  }
  function go(el, frames, ms, ease = 'ease-out', delay = 0) {
    try {
      return el.animate(frames, { duration: ms, delay, easing: ease, fill: 'forwards' }).finished.then(() => el.remove(), () => el.remove());
    } catch (e) { el.remove(); return Promise.resolve(); }
  }
  function svgLayer(inner, css = '') {
    const s = document.createElementNS(NS, 'svg');
    s.setAttribute('viewBox', `0 0 100 ${FH}`);
    s.style.cssText = `position:absolute;left:0;top:0;width:100em;height:${FH}em;opacity:0;pointer-events:none;overflow:visible;${css}`;
    s.innerHTML = inner;
    layer().appendChild(s);
    return s;
  }
  const SHADOW = 'drop-shadow(0 8px 5px rgba(0,0,0,.28))';
  const F = (h = 0, b = 1, g = 0, col = 'rgba(255,255,255,0)') => `${SHADOW} drop-shadow(0 0 ${g * U}px ${col}) hue-rotate(${h}deg) brightness(${b})`;

  function moveSprite(side, frames, ms, ease = 'ease-out', delay = 0) {
    try { return spr(side).animate(frames, { duration: ms, easing: ease, delay, fill: 'none' }).finished.catch(() => {}); }
    catch (e) { return Promise.resolve(); }
  }
  const spriteGlow = (side, col, ms = 500, b = 1.4) =>
    moveSprite(side, [{ filter: F() }, { filter: F(0, b, 2.5, col), offset: .35 }, { filter: F() }], ms, 'ease-in-out');

  function ghostAt(side, x, y, ms, delay = 0, op = .45) {
    const src = spr(side), g = src.cloneNode(false);
    g.removeAttribute('id'); g.className = src.className;
    g.style.cssText = 'pointer-events:none;transition:none;opacity:0;filter:brightness(1.8) saturate(.4);';
    src.parentNode.insertBefore(g, src);
    return go(g, [{ translate: tr(x, y), opacity: op }, { translate: tr(x, y), opacity: 0 }], ms, 'ease-out', delay);
  }

  const orbBg = (a, b) => `radial-gradient(circle at 35% 35%, #fff 0%, ${a} 30%, ${b} 70%, transparent 100%)`;
  const STAR = 'polygon(50% 0%,61% 35%,98% 35%,68% 57%,79% 91%,50% 70%,21% 91%,32% 57%,2% 35%,39% 35%)';

  /* ---------- effect building blocks ---------- */
  function glow(p, color, size = 14, ms = 450) {
    const el = mk({ x: p.x, y: p.y, w: size, bg: `radial-gradient(circle, #fff 0%, ${color} 35%, transparent 70%)` });
    return go(el, [{ scale: .2, opacity: 0 }, { scale: 1, opacity: 1, offset: .3 }, { scale: 1.35, opacity: 0 }], ms);
  }
  function ring(p, color, size = 16, ms = 600, delay = 0, thick = .7, flat = false) {
    const el = mk({ x: p.x, y: p.y, w: size, bg: 'transparent', css: `border:${thick}em solid ${color};box-sizing:border-box;filter:drop-shadow(0 0 .5em ${color});` });
    return go(el, [{ scale: flat ? '.1 .04' : '.1 .1', opacity: 1 }, { scale: flat ? '1 .4' : '1 1', opacity: 0 }], ms, 'ease-out', delay);
  }
  function burst(p, o = {}) {
    const n = o.n ?? 12, jobs = [], cols = o.colors || ['#fff'];
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + rnd(-.25, .25), d = (o.dist ?? 10) * rnd(.6, 1.25), s = (o.size ?? 2) * rnd(.7, 1.2);
      const el = mk({ x: p.x, y: p.y, w: s, h: o.stretch ? s * 3 : s, bg: pick(cols), r: o.r ?? '50%', css: o.stretch ? `rotate:${deg(a) - 90}deg;` : '' });
      jobs.push(go(el, [{ translate: '0 0', scale: 1, opacity: 1 }, { translate: `${Math.cos(a) * d}em ${Math.sin(a) * d}em`, scale: .15, opacity: 0 }], o.ms ?? 550, 'cubic-bezier(.1,.8,.3,1)'));
    }
    return Promise.all(jobs);
  }
  function star(p, color, size = 10, ms = 380) {
    const f = [{ scale: .2, rotate: '-25deg', opacity: 0 }, { scale: 1.1, rotate: '0deg', opacity: 1, offset: .3 }, { scale: 1.3, rotate: '10deg', opacity: 0 }];
    return Promise.all([
      go(mk({ x: p.x, y: p.y, w: size, bg: color, r: '0', css: `clip-path:${STAR};` }), f, ms),
      go(mk({ x: p.x, y: p.y, w: size * .55, bg: '#fff', r: '0', css: `clip-path:${STAR};` }), f, ms)
    ]);
  }
  const impact = (p, color, big) => Promise.all([
    star(p, color, big ? 16 : 11), glow(p, color, big ? 22 : 15, 420),
    burst(p, { colors: ['#fff', color], n: big ? 14 : 9, dist: big ? 13 : 9, size: big ? 2.4 : 1.8 })
  ]);
  function flashScreen(color, ms = 350, peak = .8) {
    return go(mk({ x: 50, y: FH / 2, w: 100, h: FH, bg: color, r: '0' }), [{ opacity: 0 }, { opacity: peak, offset: .2 }, { opacity: 0 }], ms, 'linear');
  }
  function shake(power = 1, ms = 400) {
    const steps = Math.max(4, Math.round(ms / 55)), f = [{ translate: '0 0' }];
    for (let i = 0; i < steps; i++) {
      const k = 1 - i / steps;
      f.push({ translate: `${(i % 2 ? -1 : 1) * power * 1.1 * k * U}px ${(i % 3 ? .4 : -.4) * power * k * U}px` });
    }
    f.push({ translate: '0 0' });
    try { return field().animate(f, { duration: ms, easing: 'linear' }).finished.catch(() => {}); } catch (e) { return Promise.resolve(); }
  }
  function dust(p, n = 7, color = 'rgba(205,185,150,.9)') {
    const jobs = [];
    for (let i = 0; i < n; i++) {
      const el = mk({ x: p.x + rnd(-5, 5), y: p.y + rnd(-1, 2), w: rnd(4, 7), bg: `radial-gradient(circle, ${color} 0%, transparent 70%)` });
      jobs.push(go(el, [{ scale: .3, translate: '0 0', opacity: .9 }, { scale: 1.4, translate: `${rnd(-7, 7)}em ${rnd(-6, -1)}em`, opacity: 0 }], 850, 'ease-out', i * 30));
    }
    return Promise.all(jobs);
  }
  function cracks(p, n = 5, len = 14, ms = 900) {
    let html = '';
    for (let i = 0; i < n; i++) {
      const base = (i / n) * Math.PI * 2 + rnd(-.3, .3);
      let x = p.x, y = p.y, pts = `${x},${y}`;
      for (let j = 0; j < 5; j++) { const a = base + rnd(-.5, .5), l = len / 5 * rnd(.7, 1.3); x += Math.cos(a) * l; y += Math.sin(a) * l * .45; pts += ` ${x},${y}`; }
      html += `<polyline points="${pts}" fill="none" stroke="#3a2a18" stroke-width=".7" stroke-linejoin="round"/>`;
    }
    return go(svgLayer(html), [{ opacity: 1 }, { opacity: 1, offset: .7 }, { opacity: 0 }], ms, 'linear');
  }
  function bolt(a, b, o = {}) {
    const segs = 9, len = Math.hypot(b.x - a.x, b.y - a.y), nx = -(b.y - a.y) / len, ny = (b.x - a.x) / len, pts = [];
    for (let i = 0; i <= segs; i++) {
      const t = i / segs, off = (i === 0 || i === segs) ? 0 : rnd(-2.6, 2.6);
      pts.push(`${a.x + (b.x - a.x) * t + nx * off},${a.y + (b.y - a.y) * t + ny * off}`);
    }
    const line = pts.join(' '), col = o.color || '#ffd800', w = o.width || 1.3;
    const s = svgLayer(
      `<polyline points="${line}" fill="none" stroke="${col}" stroke-width="${w * 1.9}" stroke-linejoin="round" stroke-linecap="round"/>` +
      `<polyline points="${line}" fill="none" stroke="#fff" stroke-width="${w}" stroke-linejoin="round" stroke-linecap="round"/>`,
      `filter:drop-shadow(0 0 .8em ${col});`);
    return go(s, [{ opacity: 0 }, { opacity: 1, offset: .1 }, { opacity: .25, offset: .3 }, { opacity: 1, offset: .5 }, { opacity: 0 }], 450, 'linear', o.delay || 0);
  }
  function rise(p, o) {
    const n = o.n ?? 4, jobs = [];
    for (let i = 0; i < n; i++) {
      const x = p.x + rnd(-(o.spread ?? 8), o.spread ?? 8), y = p.y + rnd(-3, 6), size = o.size ?? 2;
      const el = o.ch
        ? mk({ x, y, w: 3, bg: 'none', r: '0', css: 'display:flex;align-items:center;justify-content:center;', html: `<span style="font-size:${size}em;font-weight:900;color:${o.color};text-shadow:0 0 .3em rgba(0,0,0,.55);line-height:1">${o.ch}</span>` })
        : mk({ x, y, w: size, bg: o.bg || orbBg(o.color, o.color) });
      const dist = o.dist ?? 12, s = o.down ? -dist * .5 : 0, e = o.down ? dist * .5 : -dist;
      jobs.push(go(el, [{ translate: `0 ${s}em`, opacity: 0 }, { translate: `0 ${s + (e - s) * .2}em`, opacity: 1, offset: .2 }, { translate: `0 ${e}em`, opacity: 0 }], o.ms ?? 900, 'ease-out', i * 120));
    }
    return Promise.all(jobs);
  }

  /* ---------- sprite motions ---------- */
  // target is pushed back along the attack direction and returns
  function knock(c, dist = 4, ms = 380, delay = 0) {
    const d = c.dir;
    return moveSprite(c.d, [
      { translate: '0 0', rotate: '0deg' },
      { translate: tr(d.x * dist, d.y * dist), rotate: `${d.x * 6}deg`, offset: .3 },
      { translate: '0 0', rotate: '0deg' }
    ], ms, 'ease-out', delay);
  }
  // target is held back and vibrates (for streams and beams)
  function pushed(c, dist, ms) {
    const d = c.dir, f = [{ translate: '0 0' }], steps = Math.max(3, Math.round(ms / 70));
    for (let i = 0; i < steps; i++) f.push({ translate: tr(d.x * dist + (i % 2 ? .6 : -.6), d.y * dist * .6 + (i % 2 ? -.4 : .4)) });
    f.push({ translate: '0 0' });
    return moveSprite(c.d, f, ms + 250, 'linear');
  }
  // attacker runs at the target and back; returns when the hit should land
  function rush(c, o = {}) {
    const ms = o.ms ?? 760, dist = c.len * (o.reach ?? .8), dx = c.dir.x * dist, dy = c.dir.y * dist, back = o.windup ?? 2, tilt = c.dir.x * (o.tilt ?? 10);
    const done = moveSprite(c.a, [
      { translate: '0 0', rotate: '0deg' },
      { translate: tr(-c.dir.x * back, -c.dir.y * back), rotate: `${-tilt * .8}deg`, offset: .2 },
      { translate: tr(dx, dy), rotate: `${tilt}deg`, offset: .42 },
      { translate: tr(dx, dy), rotate: `${tilt}deg`, offset: .55 },
      { translate: '0 0', rotate: '0deg' }
    ], ms, 'ease-in-out');
    for (let i = 1; i <= (o.ghosts || 0); i++) ghostAt(c.a, dx * i / (o.ghosts + 1), dy * i / (o.ghosts + 1), 320, ms * .2 + i * 45);
    return { done, hitAt: ms * .42 };
  }

  /* ---------- attack styles ---------- */
  const dashMove = (color, o = {}) => async c => {
    const r = rush(c, o);
    await wait(r.hitAt);
    const jobs = [impact(c.D, color, !!o.big), knock(c, o.knock ?? 4, 400), r.done];
    if (o.big) jobs.push(shake(o.shake ?? 1.1, 380));
    await Promise.all(jobs);
  };

  // a continuous row of blobs from a to b
  function stream(a, b, o) {
    const n = o.n ?? 14, ms = o.ms ?? 420, jobs = [], dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy), nx = -dy / len, ny = dx / len;
    for (let i = 0; i < n; i++) {
      const wob = rnd(-1, 1) * (o.wobble ?? 1.2), s = (o.size ?? 3) * rnd(.8, 1.2);
      const el = o.ch
        ? mk({ x: a.x, y: a.y, w: s, bg: 'none', r: '0', css: 'display:flex;align-items:center;justify-content:center;', html: `<span style="font-size:${s}em;color:${o.color};font-weight:900;text-shadow:0 0 .3em #000">${pick(o.ch)}</span>` })
        : mk({ x: a.x, y: a.y, w: s, bg: o.bg, r: o.r ?? '50%', css: o.css || '' });
      jobs.push(go(el, [
        { translate: '0 0', scale: .5, opacity: 0 },
        { translate: `${dx * .15}em ${dy * .15}em`, scale: 1, opacity: 1, offset: .12 },
        { translate: `${dx * .5 + nx * wob * 2}em ${dy * .5 + ny * wob * 2}em`, scale: 1.05, opacity: 1, offset: .55 },
        { translate: `${dx + nx * wob}em ${dy + ny * wob}em`, scale: 1.2, opacity: 1, offset: .95 },
        { translate: `${dx + nx * wob}em ${dy + ny * wob}em`, scale: .6, opacity: 0 }
      ], ms, 'linear', i * (o.gap ?? 45)));
    }
    return Promise.all(jobs);
  }
  async function streamAttack(c, o) {
    const n = o.n ?? 14, gap = o.gap ?? 45, ms = o.ms ?? 420, dur = n * gap;
    const jobs = [stream(c.mouth, c.D, { ...o, n, gap, ms })];
    jobs.push(moveSprite(c.a, [{ translate: '0 0' }, { translate: tr(-c.dir.x * 1.2, -c.dir.y * 1.2), offset: .3 }, { translate: '0 0' }], dur + ms * .6));
    await wait(ms * .85);
    jobs.push(pushed(c, o.push ?? 2.5, dur + 100));
    if (o.shake) jobs.push(shake(o.shake, dur + 200));
    for (let t = 0; t < dur; t += 120) {
      const p = { x: c.D.x + rnd(-4, 4), y: c.D.y + rnd(-5, 5) };
      jobs.push(wait(t).then(() => Promise.all([burst(p, { colors: o.splash, n: 6, dist: 6, size: 1.8 }), glow(p, o.splash[1], 9, 350)])));
    }
    await Promise.all(jobs);
    if (o.end) await o.end(c);
  }

  async function beamAttack(c, o) {
    const a = c.mouth, b = c.D, len = Math.hypot(b.x - a.x, b.y - a.y), ang = Math.atan2(b.y - a.y, b.x - a.x), t = o.thick ?? 4, ms = o.ms ?? 800;
    await Promise.all([glow(a, o.color, 12, 450), ring(a, o.color, 14, 450)]);
    const part = (th, bg, extra = '') => mk({ x: a.x + len / 2, y: a.y, w: len, h: th, bg, r: '1em', css: `transform-origin:0 50%;rotate:${ang}rad;${extra}` });
    const f = [{ scale: '0 .3', opacity: 1 }, { scale: '1 1', opacity: 1, offset: .15 }, { scale: '1 1', opacity: 1, offset: .75 }, { scale: '1 0', opacity: 0 }];
    const jobs = [
      go(part(t * 1.9, `linear-gradient(180deg, transparent, ${o.color}, transparent)`, 'filter:blur(.5em);'), f, ms),
      go(part(t * .7, 'linear-gradient(180deg, transparent, #fff 40%, #fff 60%, transparent)'), f, ms),
      glow(a, o.color, 9, ms)
    ];
    await wait(130);
    jobs.push(pushed(c, o.push ?? 4, ms - 150), shake(o.shake ?? 1, ms - 200));
    for (let k = 0; k < ms - 250; k += 150) {
      const p = { x: c.D.x + rnd(-3, 3), y: c.D.y + rnd(-4, 4) };
      jobs.push(wait(k).then(() => Promise.all([glow(p, o.color, 12, 350), burst(p, { colors: ['#fff', o.color], n: 8, dist: 9, size: 1.8, stretch: true })])));
    }
    await Promise.all(jobs);
    if (o.end) await o.end(c);
  }

  async function orbShot(c, o) {
    const s = o.size ?? 6, dx = c.D.x - c.mouth.x, dy = c.D.y - c.mouth.y, jobs = [];
    const orb = mk({ x: c.mouth.x, y: c.mouth.y, w: s, bg: orbBg(o.color, o.dark || o.color), css: `box-shadow:0 0 2em ${o.color};` });
    for (let i = 1; i <= 5; i++) {
      const t = mk({ x: c.mouth.x, y: c.mouth.y, w: s * (1 - i * .12), bg: orbBg(o.color, o.dark || o.color) });
      jobs.push(go(t, [{ translate: '0 0', scale: .3, opacity: .5 }, { translate: `${dx}em ${dy}em`, scale: .8, opacity: .3 }], 460, 'ease-in', i * 35));
    }
    await go(orb, [{ translate: '0 0', scale: .4, opacity: 1 }, { translate: `${dx}em ${dy}em`, scale: 1.1, opacity: 1 }], 460, 'ease-in');
    await Promise.all([...jobs, impact(c.D, o.color, true), knock(c, 4, 350), shake(1, 350), ring(c.D, o.color, 18, 500)]);
  }

  function claws(p, color, o = {}) {
    const n = o.n ?? 3, ang = o.angle ?? 50, a = ang * Math.PI / 180, jobs = [];
    for (let i = 0; i < n; i++) {
      const off = (i - (n - 1) / 2) * 3;
      const el = mk({ x: p.x - Math.sin(a) * off, y: p.y + Math.cos(a) * off, w: 18, h: 1.1, r: '1em',
        bg: `linear-gradient(90deg, transparent, ${color} 25%, #fff 50%, ${color} 75%, transparent)`, css: `rotate:${ang}deg;filter:drop-shadow(0 0 .5em ${color});` });
      jobs.push(go(el, [{ scale: '0 1', opacity: 1 }, { scale: '1 1', opacity: 1, offset: .35 }, { scale: '1 1', opacity: 0 }], 380, 'ease-out', (o.delay || 0) + i * 50));
    }
    return Promise.all(jobs);
  }
  const slashMove = o => async c => {
    const r = rush(c, { reach: .72, ms: 640, tilt: 4 }), jobs = [r.done];
    await wait(r.hitAt - 80);
    for (let k = 0; k < (o.sets ?? 1); k++) {
      const p = { x: c.D.x + rnd(-2, 2), y: c.D.y + rnd(-2, 2) };
      jobs.push(claws(p, o.color, { n: o.n ?? 3, angle: (k % 2 ? 130 : 50) + rnd(-10, 10), delay: k * 140 }));
      jobs.push(wait(k * 140 + 90).then(() => Promise.all([burst(p, { colors: ['#fff', o.color], n: 7, dist: 8, size: 1.5, stretch: true }), knock(c, 2.2, 260)])));
    }
    await Promise.all(jobs);
  };

  const punchMove = o => async c => {
    const n = o.n ?? 1, step = { x: c.dir.x * c.len * .6, y: c.dir.y * c.len * .6 }, jobs = [];
    jobs.push(moveSprite(c.a, [{ translate: '0 0' }, { translate: tr(step.x, step.y), offset: .2 }, { translate: tr(step.x, step.y), offset: .85 }, { translate: '0 0' }], 400 + n * 210, 'ease-in-out'));
    await wait(180);
    for (let i = 0; i < n; i++) {
      const p = { x: c.D.x + rnd(-3, 3), y: c.D.y + rnd(-5, 4) };
      const from = { x: c.A.x + step.x + c.dir.x * 5, y: c.A.y + step.y + c.dir.y * 5 };
      const fist = mk({ x: from.x, y: from.y, w: o.kick ? 5.5 : 4.2, bg: orbBg(o.color, o.dark || o.color), css: `box-shadow:0 0 1.6em ${o.color};` });
      jobs.push(go(fist, [{ translate: '0 0', scale: .7, opacity: 1 }, { translate: `${p.x - from.x}em ${p.y - from.y}em`, scale: 1.2, opacity: 1, offset: .85 }, { translate: `${p.x - from.x}em ${p.y - from.y}em`, scale: 1.2, opacity: 0 }], 170, 'ease-in'));
      await wait(160);
      jobs.push(impact(p, o.color, !!o.big && i === n - 1), knock(c, 2.5, 260));
      if (o.big && i === n - 1) jobs.push(shake(1.2, 380));
      await wait(60);
    }
    await Promise.all(jobs);
  };

  async function whip(c, o) {
    const len = c.len * .9, ang = deg(Math.atan2(c.vec.y, c.vec.x)), base = { x: c.A.x + c.dir.x * 6, y: c.A.y }, jobs = [];
    for (let k = 0; k < (o.sets ?? 2); k++) {
      const side = k % 2 ? -1 : 1;
      const el = mk({ x: base.x + len / 2, y: base.y, w: len, h: 1.8, r: '0',
        bg: 'linear-gradient(180deg, #2f8a2a, #8fe060 50%, #2f8a2a)', css: 'transform-origin:0 50%;clip-path:polygon(0 15%,100% 44%,100% 56%,0 85%);filter:drop-shadow(0 0 .4em #1a5a14);' });
      jobs.push(go(el, [
        { rotate: `${ang - 70 * side}deg`, scale: '.3 1', opacity: 1 },
        { rotate: `${ang + 4 * side}deg`, scale: '1 1', opacity: 1, offset: .55 },
        { rotate: `${ang + 12 * side}deg`, scale: '1 1', opacity: 0 }
      ], 460, 'ease-in', k * 380));
      jobs.push(wait(k * 380 + 260).then(() => Promise.all([impact(c.D, '#78c850', false), knock(c, 3, 300)])));
    }
    await Promise.all(jobs);
  }

  async function rainAttack(c, o) {
    const n = o.n ?? 6, jobs = [];
    for (let i = 0; i < n; i++) {
      const p = { x: c.D.x + rnd(-9, 9), y: c.D.y + rnd(-4, 7) }, s = o.size * rnd(.8, 1.3), delay = i * 110, rot = `${rnd(-200, 200)}deg`;
      const el = mk({ x: p.x, y: p.y, w: s, h: s * (o.tall ?? 1), bg: o.bg, r: o.r ?? '0', css: o.css || '' });
      jobs.push(go(el, [
        { translate: `${rnd(-3, 3)}em ${-(p.y + 6)}em`, rotate: '0deg', opacity: 1 },
        { translate: '0 0', rotate: rot, opacity: 1, offset: .88 },
        { translate: '0 0', rotate: rot, opacity: 0 }
      ], 600, 'ease-in', delay));
      jobs.push(wait(delay + 500).then(() => Promise.all([burst(p, { colors: o.splash, n: 7, dist: 6, size: 1.8 }), dust(p, 2)])));
    }
    jobs.push(wait(500).then(() => Promise.all([shake(o.shake ?? .9, n * 110), pushed(c, 1.5, n * 110)])));
    await Promise.all(jobs);
  }

  const powder = (colors, n = 24) => async c => {
    const jobs = [];
    for (let i = 0; i < n; i++) {
      const s = rnd(1, 2.4), dx = c.D.x + rnd(-8, 8) - c.mouth.x, dy = c.D.y + rnd(-10, 8) - c.mouth.y;
      const el = mk({ x: c.mouth.x, y: c.mouth.y, w: s, bg: pick(colors), css: 'filter:blur(.1em);' });
      jobs.push(go(el, [
        { translate: '0 0', opacity: 0 },
        { translate: `${dx * .5 + rnd(-6, 6)}em ${dy * .5 + rnd(-8, 0)}em`, opacity: 1, offset: .45 },
        { translate: `${dx}em ${dy}em`, opacity: 1, offset: .8 },
        { translate: `${dx + rnd(-2, 2)}em ${dy + 2}em`, opacity: 0 }
      ], 900, 'ease-out', i * 28));
    }
    jobs.push(wait(600).then(() => glow(c.D, colors[0], 18, 700)));
    await Promise.all(jobs);
  };

  const soundWaves = (color = '#fff', n = 3) => async c => {
    const ang = deg(Math.atan2(c.dir.y, c.dir.x)), jobs = [];
    jobs.push(moveSprite(c.a, [{ transform: 'scale(1)' }, { transform: 'scale(1.12,.92)', offset: .3 }, { transform: 'scale(1)' }], 500));
    for (let i = 0; i < n; i++) {
      const el = mk({ x: c.mouth.x, y: c.mouth.y, w: 9, bg: 'transparent', css: `border:.7em solid transparent;border-right-color:${color};box-sizing:border-box;rotate:${ang}deg;filter:drop-shadow(0 0 .4em ${color});` });
      jobs.push(go(el, [
        { translate: '0 0', scale: .5, opacity: 0 },
        { translate: `${c.vec.x * .12}em ${c.vec.y * .12}em`, scale: .8, opacity: 1, offset: .2 },
        { translate: `${c.vec.x * .8}em ${c.vec.y * .8}em`, scale: 1.8, opacity: 0 }
      ], 800, 'ease-out', i * 170));
    }
    await Promise.all(jobs);
  };

  const buff = (color, ch) => async c => {
    await Promise.all([spriteGlow(c.a, color, 800, 1.5), glow(c.A, color, 24, 800), ring(c.A, color, 22, 700), rise(c.A, { ch, color, n: 4, size: 2.6, spread: 7, ms: 900 })]);
  };
  const shield = color => async c => {
    const el = mk({ x: c.A.x + c.dir.x * 9, y: c.A.y, w: 14, h: 30, r: '40%',
      bg: `linear-gradient(135deg, rgba(255,255,255,.55), ${color} 60%, rgba(255,255,255,.3))`, css: `border:.4em solid rgba(255,255,255,.8);box-sizing:border-box;box-shadow:0 0 2em ${color};` });
    await go(el, [{ scale: '.2 .2', opacity: 0 }, { scale: '1 1', opacity: .9, offset: .25 }, { scale: '1.05 1.05', opacity: .9, offset: .7 }, { scale: '1.1 1.1', opacity: 0 }], 1000);
  };
  const drain = (color, dark) => async c => {
    const jobs = [];
    for (let i = 0; i < 14; i++) {
      const s = rnd(1.4, 2.6), dx = c.A.x - c.D.x, dy = c.A.y - c.D.y;
      jobs.push(go(mk({ x: c.D.x + rnd(-5, 5), y: c.D.y + rnd(-6, 6), w: s, bg: orbBg(color, dark) }), [
        { translate: '0 0', scale: .6, opacity: 0 }, { translate: `${dx * .1}em ${dy * .1}em`, scale: 1, opacity: 1, offset: .15 },
        { translate: `${dx}em ${dy}em`, scale: .5, opacity: 0 }
      ], 750, 'ease-in', i * 55));
    }
    jobs.push(glow(c.D, color, 16, 500), knock(c, 1.5, 300), wait(700).then(() => glow(c.A, color, 18, 500)));
    await Promise.all(jobs);
  };

  /* ---------- special moves ---------- */
  async function thunder(c, o = {}) {
    const D = c.D, jobs = [flashScreen('rgba(255,248,170,.9)', 450, .7), glow(D, '#ffe94a', 26, 520)];
    for (let i = 0; i < (o.bolts ?? 2); i++) jobs.push(bolt({ x: D.x + rnd(-6, 6), y: -2 }, { x: D.x + rnd(-2, 2), y: D.y }, { delay: i * 110, width: o.width ?? 1.4 }));
    await wait(130);
    jobs.push(shake(o.shake ?? 1.1, 420), spriteGlow(c.d, '#ffe94a', 500, 2),
      burst(D, { colors: ['#fff6a0', '#ffe030'], n: 14, dist: 11, size: 1.6, stretch: true }));
    await Promise.all(jobs);
  }
  async function zap(c, n = 3) {
    const jobs = [glow(c.mouth, '#ffe94a', 9, 450)];
    for (let i = 0; i < n; i++) jobs.push(bolt(c.mouth, c.D, { delay: i * 120, width: 1 }));
    await wait(120);
    jobs.push(impact(c.D, '#ffe94a', false), spriteGlow(c.d, '#ffe94a', 450, 1.8), knock(c, 2, 300));
    await Promise.all(jobs);
  }

  async function seismicToss(c) {
    const T = 2400, g = { x: c.dir.x * c.len * .62, y: c.dir.y * c.len * .62 };
    const Co = { x: c.A.x + g.x, y: c.A.y + g.y - 6 }, rx = 12, ry = 6;
    const rel = p => tr(p.x - c.D.x, p.y - c.D.y);
    const G = { x: c.A.x + g.x + c.dir.x * 8, y: c.D.y + 4 };
    const jobs = [];
    jobs.push(moveSprite(c.a, [
      { translate: '0 0' }, { translate: tr(-c.dir.x * 2, -c.dir.y * 2), offset: .08 }, { translate: tr(g.x, g.y), offset: .175 },
      { translate: tr(g.x, g.y), offset: .78 }, { translate: tr(g.x * .2, g.y * .2) }
    ], T, 'ease-in-out'));
    const f = [{ translate: '0 0', rotate: '0deg', offset: 0, easing: 'linear' }, { translate: '0 0', rotate: '0deg', offset: .175, easing: 'ease-out' }];
    const steps = 36;
    for (let i = 0; i <= steps; i++) {
      const th = (i / steps) * Math.PI * 6;
      f.push({ translate: rel({ x: Co.x + rx * Math.cos(th), y: Co.y + ry * Math.sin(th) }), rotate: `${deg(th)}deg`, offset: .26 + (.71 - .26) * i / steps, easing: i === steps ? 'ease-out' : 'linear' });
    }
    f.push({ translate: rel({ x: Co.x + c.dir.x * 3, y: Co.y - 10 }), rotate: '1180deg', offset: .75, easing: 'ease-in' });
    f.push({ translate: rel(G), rotate: '1250deg', offset: .8, easing: 'linear' });
    f.push({ translate: rel(G), rotate: '1250deg', offset: .86, easing: 'ease-in-out' });
    f.push({ translate: '0 0', rotate: '1440deg', offset: 1 });
    jobs.push(moveSprite(c.d, f, T, 'linear'));
    jobs.push(wait(420).then(() => Promise.all([star(c.D, '#fff', 10, 300), spriteGlow(c.d, '#fff', 300, 2)])));
    for (let i = 0; i < 3; i++) jobs.push(ring(Co, 'rgba(255,255,255,.75)', 26, 420, 620 + i * 330, .3, true));
    jobs.push(wait(T * .8).then(() => Promise.all([
      dust(G, 9), cracks(G, 6, 16), ring(G, '#d8c8a0', 22, 600, 0, .6, true), star(G, '#ffd23a', 18, 450), shake(1.9, 600),
      burst(G, { colors: ['#c9a96a', '#fff', '#8a6a3a'], n: 16, dist: 12, size: 2.4, r: '30%' })
    ])));
    await Promise.all(jobs);
  }

  async function surf(c) {
    const dirx = c.dir.x >= 0 ? 1 : -1, cx0 = c.A.x - dirx * 20, travel = dirx * 130, ms = 1250;
    const frac = ((c.D.x - (cx0 + dirx * 35)) * dirx) / (travel * dirx);
    let foam = '';
    for (let i = 0; i < 8; i++) foam += `<i style="position:absolute;left:${i * 12.5}%;top:-2.6em;width:6em;height:6em;border-radius:50%;background:#fff;opacity:.9"></i>`;
    const wave = mk({ x: cx0, y: FH * .72, w: 70, h: FH * .9, r: '50% 50% 0 0 / 18% 18% 0 0', html: foam,
      bg: 'linear-gradient(180deg, rgba(200,240,255,.95) 0%, #4aa3ff 16%, #1f6fe0 100%)' });
    const jobs = [go(wave, [{ translate: '0 0', opacity: 1 }, { translate: `${travel}em 0`, opacity: 1, offset: .9 }, { translate: `${travel}em 0`, opacity: 0 }], ms, 'ease-in-out')];
    jobs.push(go(mk({ x: 50, y: FH / 2, w: 100, h: FH, r: '0', bg: 'rgba(40,120,255,.25)' }), [{ opacity: 0 }, { opacity: 1, offset: .3 }, { opacity: 0 }], ms, 'linear'));
    jobs.push(wait(ms * frac * .85).then(() => Promise.all([
      burst(c.D, { colors: ['#fff', '#9bc8ff', '#3a86f0'], n: 26, dist: 15, size: 3 }), ring(feet(c.d), '#bfe0ff', 26, 600, 0, .6, true),
      shake(1.5, 600), knock(c, 6, 600), spriteGlow(c.d, '#4aa3ff', 600, 1.2)
    ])));
    await Promise.all(jobs);
  }

  async function earthquake(c) {
    const jobs = [shake(1.7, 1300), cracks(feet(c.a), 3, 22, 1200), cracks(feet(c.d), 5, 18, 1200)];
    for (const s of [c.a, c.d]) {
      const f = [{ translate: '0 0' }];
      for (let i = 0; i < 6; i++) f.push({ translate: tr(0, i % 2 ? 0 : -1.6) });
      f.push({ translate: '0 0' });
      jobs.push(moveSprite(s, f, 1300, 'linear'));
    }
    for (let t = 0; t < 1100; t += 170) jobs.push(wait(t).then(() => dust({ x: rnd(8, 92), y: rnd(FH * .45, FH * .9) }, 2)));
    jobs.push(wait(200).then(() => burst(feet(c.d), { colors: ['#b08848', '#6a4a28', '#fff'], n: 20, dist: 12, size: 2.6, r: '30%' })));
    await Promise.all(jobs);
  }

  async function explosion(c) {
    const P = { x: (c.A.x + c.D.x) / 2, y: (c.A.y + c.D.y) / 2 };
    await Promise.all([moveSprite(c.a, [{ transform: 'scale(1)' }, { transform: 'scale(1.3)' }], 450, 'ease-in'), glow(c.A, '#ffb040', 18, 450), spriteGlow(c.a, '#fff', 450, 2.2)]);
    const ball = mk({ x: P.x, y: P.y, w: 36, bg: 'radial-gradient(circle,#fff 0%,#ffe070 25%,#ff7a1a 55%,#d8300a 75%,transparent 100%)' });
    await Promise.all([
      go(ball, [{ scale: .1, opacity: 1 }, { scale: 1, opacity: 1, offset: .5 }, { scale: 1.4, opacity: 0 }], 800),
      flashScreen('#fff', 700, 1), shake(2.4, 700), ring(P, '#fff', 60, 700, 0, 1), ring(P, '#ff9a30', 60, 800, 120, 1.2),
      burst(P, { colors: ['#fff', '#ffcf40', '#ff6a1a'], n: 26, dist: 28, size: 3.5 }), knock(c, 8, 650)
    ]);
  }

  async function psychic(c, o = {}) {
    const jobs = [glow(c.A, '#f85888', 10, 500), moveSprite(c.d, [
      { translate: '0 0', rotate: '0deg', filter: F() },
      { translate: tr(0, -3), rotate: '-4deg', filter: F(60, 1.3), offset: .2 },
      { translate: tr(0, -3.5), rotate: '4deg', filter: F(120, 1.3), offset: .45 },
      { translate: tr(0, -3), rotate: '-3deg', filter: F(60, 1.3), offset: .7 },
      { translate: '0 0', rotate: '0deg', filter: F() }
    ], 1100, 'ease-in-out')];
    for (let i = 0; i < 4; i++) jobs.push(ring(c.D, i % 2 ? '#fff' : '#f85888', 14 + i * 5, 700, i * 200));
    jobs.push(glow(c.D, '#f85888', 24, 900));
    await Promise.all(jobs);
    await Promise.all([impact(c.D, '#f85888', !o.small), shake(o.small ? .5 : 1, 300)]);
  }

  async function blizzard(c) {
    const jobs = [go(mk({ x: 50, y: FH / 2, w: 100, h: FH, r: '0', bg: 'rgba(190,230,255,.35)' }), [{ opacity: 0 }, { opacity: 1, offset: .3 }, { opacity: 0 }], 1400, 'linear')];
    for (let i = 0; i < 34; i++) {
      const el = mk({ x: rnd(-10, 110), y: rnd(-6, FH * .5), w: rnd(8, 16), h: .5, r: '1em', bg: 'linear-gradient(90deg, transparent, #fff)', css: 'rotate:55deg;' });
      jobs.push(go(el, [{ translate: '0 0', opacity: 0 }, { translate: '6em 10em', opacity: 1, offset: .2 }, { translate: '34em 56em', opacity: 0 }], 800, 'linear', i * 25));
    }
    jobs.push(wait(500).then(() => rainAttack(c, { n: 6, size: 3.5, tall: 2.2, bg: 'linear-gradient(#e8fbff,#7fd0ea)', css: 'clip-path:polygon(0 0,100% 0,50% 100%);', splash: ['#fff', '#bff0ff', '#7fd0ea'], shake: 1.2 })));
    await Promise.all(jobs);
  }

  async function eruption(c) {
    const f = feet(c.d), jobs = [cracks(f, 4, 12, 700), dust(f, 6)];
    for (let i = 0; i < 5; i++) {
      const p = { x: f.x + (i - 2) * 4, y: f.y }, el = mk({ x: p.x, y: p.y, w: 4, h: 9, r: '0', bg: 'linear-gradient(#c9a96a,#6a4a28)', css: 'clip-path:polygon(50% 0,100% 100%,0 100%);' });
      jobs.push(go(el, [{ translate: '0 4em', opacity: 1 }, { translate: '0 -4em', opacity: 1, offset: .35 }, { translate: '0 4em', opacity: 0 }], 700, 'ease-out', i * 60));
    }
    jobs.push(shake(1, 500), moveSprite(c.d, [{ translate: '0 0' }, { translate: tr(0, -4), offset: .3 }, { translate: '0 0' }], 700), wait(200).then(() => impact(c.D, '#b08848', false)));
    await Promise.all(jobs);
  }

  async function missFx(c) {
    const r = rush(c, { reach: .55, ms: 640 });
    await wait(r.hitAt * .8);
    await Promise.all([r.done, ring(c.D, 'rgba(255,255,255,.8)', 12, 400),
      moveSprite(c.d, [{ translate: '0 0' }, { translate: tr(0, -6) }, { translate: '0 0' }], 600, 'ease-in-out')]);
  }

  /* ---------- move table ---------- */
  const FIRE = ['#fff3a0', '#ff9a2a', '#e8341c'], WATER = ['#e8f8ff', '#8fc8ff', '#3a86f0'], POIS = ['#f0b0f0', '#c060c0', '#a040a0'], LEAF = ['#cfffb0', '#78c850', '#3a8a2a'], SAND = ['#e8d0a0', '#b08848', '#8a6a3a'];
  const BUBBLE = 'radial-gradient(circle at 30% 30%, rgba(255,255,255,.95) 0, rgba(190,235,255,.35) 40%, rgba(120,190,255,.5) 70%, rgba(255,255,255,.75) 72%, transparent 74%)';
  const WGUN = { n: 16, gap: 40, size: 3, bg: orbBg('#bfe6ff', '#2f7be8'), splash: WATER };
  const FLAME = { n: 22, gap: 35, size: 4, bg: orbBg('#ffe27a', '#e8341c'), splash: FIRE, push: 3 };
  const NEEDLE = { n: 7, gap: 60, size: 1.6, ms: 330, bg: 'linear-gradient(90deg,#fff,#e8e8a0)', r: '1em', css: 'height:.6em;', splash: ['#fff', '#f0f0a0', '#fff'] };

  const MOVES = {
    // streams
    'water-gun': c => streamAttack(c, WGUN),
    'bubble': c => streamAttack(c, { n: 8, gap: 90, size: 3.8, ms: 650, wobble: 3, bg: BUBBLE, splash: WATER, push: 1.5 }),
    'bubblebeam': c => streamAttack(c, { n: 14, gap: 55, size: 3.4, ms: 520, wobble: 2.5, bg: BUBBLE, splash: WATER, push: 2.5 }),
    'hydro-pump': c => streamAttack(c, { n: 26, gap: 30, size: 5.5, ms: 380, bg: orbBg('#cfeaff', '#1f6fe0'), splash: WATER, push: 5, shake: 1, end: x => ring(x.D, '#9bc0ff', 26, 600) }),
    'flamethrower': c => streamAttack(c, FLAME),
    'ember': c => streamAttack(c, { n: 6, gap: 90, size: 3, ms: 450, bg: orbBg('#ffe27a', '#e8341c'), splash: FIRE, push: 1.5 }),
    'fire-blast': async c => {
      await streamAttack(c, { n: 9, gap: 60, size: 4.5, bg: orbBg('#ffe27a', '#e8341c'), splash: FIRE });
      await Promise.all([star(c.D, '#ff5a1a', 26, 650), glow(c.D, '#ff8a2a', 28, 650), shake(1.4, 500), burst(c.D, { colors: FIRE, n: 22, dist: 15, size: 3 })]);
    },
    'acid': c => streamAttack(c, { n: 12, gap: 50, size: 3, wobble: 2, bg: orbBg('#f0b0f0', '#a040a0'), splash: POIS }),
    'poison-sting': c => streamAttack(c, { ...NEEDLE, n: 4 }),
    'pin-missile': c => streamAttack(c, { ...NEEDLE, n: 9 }),
    'twineedle': c => streamAttack(c, { ...NEEDLE, n: 6 }),
    'sand-attack': c => streamAttack(c, { n: 16, gap: 35, size: 1.8, wobble: 3, bg: orbBg('#e8d0a0', '#8a6a3a'), splash: SAND, push: 1 }),
    'string-shot': c => streamAttack(c, { n: 12, gap: 40, size: 2.4, wobble: 2, bg: 'radial-gradient(circle,#fff,#dfe8ff 60%,transparent)', splash: ['#fff', '#dfe8ff', '#fff'], push: 1 }),
    'leech-seed': c => streamAttack(c, { n: 4, gap: 120, size: 2.6, ms: 600, wobble: 3, bg: orbBg('#cfffb0', '#3a8a2a'), splash: LEAF, push: 0 }),
    'sing': c => streamAttack(c, { n: 7, gap: 110, size: 3, ms: 700, wobble: 3, ch: ['♪', '♫'], color: '#ffd0f0', splash: ['#fff', '#ffd0f0', '#fff'], push: 0 }),
    // beams
    'hyper-beam': c => beamAttack(c, { color: '#ffa030', thick: 6, ms: 1000, push: 5, shake: 1.4 }),
    'ice-beam': c => beamAttack(c, { color: '#8fe8ff', thick: 3.6, end: x => burst(x.D, { colors: ['#fff', '#bff0ff', '#7fd0ea'], n: 14, dist: 10, size: 2, r: '0', stretch: true }) }),
    'psybeam': c => beamAttack(c, { color: '#f070c0', thick: 3.4 }),
    'aurora-beam': c => beamAttack(c, { color: '#7affc8', thick: 3.4 }),
    'signal-beam': c => beamAttack(c, { color: '#e8e060', thick: 3.2 }),
    // electric
    'thundershock': c => zap(c, 2),
    'thunderbolt': async c => { await Promise.all([zap(c, 2), thunder(c, { bolts: 1 })]); },
    'thunder': c => thunder(c, { bolts: 4, shake: 1.5, width: 1.8 }),
    'thunder-wave': async c => {
      await Promise.all([0, 1, 2].map(i => ring(c.mouth, '#ffe94a', 10, 600, i * 150, .5)));
      await zap(c, 2);
    },
    // dashes
    'tackle': dashMove('#ffffff'),
    'body-slam': dashMove('#ffd9a0', { big: 1, shake: 1.3 }),
    'quick-attack': dashMove('#ffffff', { ghosts: 4, ms: 520, reach: .85, windup: 1 }),
    'take-down': dashMove('#ffb070', { big: 1 }),
    'double-edge': dashMove('#ffb070', { big: 1, shake: 1.5 }),
    'headbutt': dashMove('#fff0a0', { big: 1 }),
    'slam': dashMove('#ffffff', { big: 1 }),
    'strength': dashMove('#ffd0a0', { big: 1 }),
    'horn-attack': dashMove('#ffffff', { ghosts: 2 }),
    'peck': dashMove('#fff6c0', { ms: 600 }),
    'drill-peck': dashMove('#fff6c0', { ms: 600, big: 1 }),
    'rage': dashMove('#ff7a5a', { big: 1 }),
    // punches and kicks
    'fire-punch': punchMove({ color: '#ff7a1a', dark: '#e8341c' }),
    'thunder-punch': punchMove({ color: '#ffe030', dark: '#e0a800' }),
    'ice-punch': punchMove({ color: '#8fe8ff', dark: '#3aa8d0' }),
    'mega-punch': punchMove({ color: '#ffffff', big: 1 }),
    'comet-punch': punchMove({ color: '#ffffff', n: 4 }),
    'double-slap': punchMove({ color: '#ffffff', n: 3 }),
    'mega-kick': punchMove({ color: '#ffe0a0', kick: 1, big: 1 }),
    'double-kick': punchMove({ color: '#ffe0a0', kick: 1, n: 2 }),
    'jump-kick': punchMove({ color: '#ffe0a0', kick: 1, big: 1 }),
    'low-kick': punchMove({ color: '#ffe0a0', kick: 1 }),
    'rolling-kick': punchMove({ color: '#ffe0a0', kick: 1 }),
    'karate-chop': slashMove({ color: '#ffffff', n: 1 }),
    'submission': punchMove({ color: '#ff9a7a', n: 2 }),
    // claws, whips, wings
    'scratch': slashMove({ color: '#ffffff' }),
    'slash': slashMove({ color: '#ffffff', sets: 2 }),
    'cut': slashMove({ color: '#e8f0ff', n: 1 }),
    'fury-swipes': slashMove({ color: '#ffffff', sets: 3 }),
    'fury-attack': dashMove('#fff6c0', { ms: 560 }),
    'wing-attack': slashMove({ color: '#e0f0ff', n: 2, sets: 2 }),
    'metal-claw': slashMove({ color: '#c8d0e0' }),
    'vine-whip': c => whip(c, {}),
    'razor-leaf': async c => {
      await Promise.all([streamAttack(c, { n: 8, gap: 60, size: 3.4, wobble: 3, ms: 420, bg: 'linear-gradient(135deg,#9af070,#2f8a2a)', r: '0 100% 0 100%', splash: LEAF, push: 1.5 }), wait(450).then(() => claws(c.D, '#78c850', { n: 2, angle: 60 }))]);
    },
    // field and heavy moves
    'seismic-toss': seismicToss,
    'surf': surf,
    'earthquake': earthquake,
    'rock-slide': c => rainAttack(c, { n: 7, size: 5, bg: 'linear-gradient(135deg,#b8a77a,#6b5a38)', css: 'clip-path:polygon(10% 20%,45% 0,90% 15%,100% 60%,70% 100%,20% 90%,0 55%);', splash: ['#b8a77a', '#6b5a38', '#fff'], shake: 1.3 }),
    'rock-throw': c => rainAttack(c, { n: 3, size: 5, bg: 'linear-gradient(135deg,#b8a77a,#6b5a38)', css: 'clip-path:polygon(10% 20%,45% 0,90% 15%,100% 60%,70% 100%,20% 90%,0 55%);', splash: ['#b8a77a', '#6b5a38', '#fff'] }),
    'blizzard': blizzard,
    'explosion': explosion,
    'self-destruct': explosion,
    'psychic': psychic,
    'confusion': c => psychic(c, { small: true }),
    'mega-drain': drain('#9af070', '#2f8a2a'),
    'absorb': drain('#9af070', '#2f8a2a'),
    'giga-drain': drain('#9af070', '#2f8a2a'),
    'leech-life': drain('#e86a6a', '#8a1a1a'),
    'night-shade': c => orbShot(c, { color: '#a07ad8', dark: '#2a1850' }),
    'lick': c => orbShot(c, { color: '#d8a0e8', dark: '#6a3a8a', size: 4 }),
    'dragon-rage': c => orbShot(c, { color: '#9a78ff', dark: '#3a1ad8' }),
    // status moves
    'growl': soundWaves('#ffffff'),
    'screech': soundWaves('#ffd0d0', 4),
    'supersonic': soundWaves('#c0a0ff', 4),
    'sleep-powder': powder(['#c8a0ff', '#e8d8ff', '#a070e0']),
    'stun-spore': powder(['#ffe94a', '#fff6a0', '#e0b800']),
    'poison-powder': powder(['#f0b0f0', '#c060c0', '#a040a0']),
    'spore': powder(['#ffd8a0', '#fff', '#e8a060'], 32),
    'smokescreen': async c => { await powder(['#555', '#888', '#aaa'], 22)(c); await dust(c.D, 6, 'rgba(90,90,90,.9)'); },
    'hypnosis': async c => {
      const el = mk({ x: c.D.x, y: c.D.y, w: 22, bg: 'conic-gradient(from 0deg,#b57aff,#fff 25%,#b57aff 50%,#fff 75%,#b57aff)',
        css: '-webkit-mask-image:radial-gradient(circle,transparent 14%,#000 15%,#000 58%,transparent 62%);mask-image:radial-gradient(circle,transparent 14%,#000 15%,#000 58%,transparent 62%);' });
      await Promise.all([go(el, [{ scale: 1.3, rotate: '0deg', opacity: 0 }, { scale: 1, rotate: '240deg', opacity: .9, offset: .3 }, { scale: .25, rotate: '720deg', opacity: 0 }], 1100, 'ease-in-out'), glow(c.A, '#b57aff', 10, 500)]);
    },
    'confuse-ray': c => orbShot(c, { color: '#b080ff', dark: '#4a2a8a', size: 5 }),
    'toxic': c => streamAttack(c, { n: 10, gap: 55, size: 3, wobble: 2, bg: orbBg('#f0b0f0', '#7a2a8a'), splash: POIS, push: 0 }),
    'swords-dance': buff('#ff5a5a', '⚔'),
    'harden': buff('#c8d0e0'), 'defense-curl': buff('#c8d0e0'), 'withdraw': buff('#7ab8ff'), 'barrier': buff('#c8d0e0'), 'acid-armor': buff('#c060c0'),
    'growth': buff('#78c850'), 'sharpen': buff('#ffffff'), 'meditate': buff('#f85888'), 'amnesia': buff('#f85888'), 'minimize': buff('#ffffff'),
    'agility': async c => {
      const jobs = [spriteGlow(c.a, '#8fe0ff', 700, 1.3)];
      for (let i = 0; i < 10; i++) jobs.push(go(mk({ x: c.A.x + rnd(-8, 8), y: c.A.y + rnd(-9, 9), w: rnd(8, 14), h: .5, r: '1em', bg: 'linear-gradient(90deg,transparent,#fff)' }),
        [{ translate: `${-c.dir.x * 8}em 0`, opacity: 0 }, { translate: '0 0', opacity: 1, offset: .3 }, { translate: `${c.dir.x * 14}em 0`, opacity: 0 }], 500, 'ease-out', i * 50));
      await Promise.all(jobs);
    },
    'double-team': async c => {
      const jobs = [];
      for (let i = 0; i < 6; i++) jobs.push(ghostAt(c.a, (i % 2 ? 1 : -1) * (3 + i * 1.6), (i % 3 - 1) * 1.8, 750, i * 80, .55));
      await Promise.all(jobs);
    },
    'reflect': shield('rgba(255,200,120,.45)'),
    'light-screen': shield('rgba(255,240,120,.45)')
  };

  MOVES['thunder-shock'] = MOVES.thundershock;
  MOVES['bubble-beam'] = MOVES.bubblebeam;

  const TYPE_FX = {
    normal: c => MOVES.tackle(c), fighting: c => MOVES['karate-chop'](c), flying: c => MOVES['wing-attack'](c),
    poison: c => MOVES.acid(c), ground: eruption, rock: c => MOVES['rock-throw'](c),
    bug: c => streamAttack(c, { n: 10, gap: 50, size: 1.8, wobble: 3, bg: orbBg('#e0f060', '#6a8a10'), splash: ['#e0f060', '#a8b820', '#fff'] }),
    ghost: c => orbShot(c, { color: '#a07ad8', dark: '#2a1850' }), steel: c => MOVES['metal-claw'](c),
    fire: c => MOVES.ember(c), water: c => MOVES['water-gun'](c), grass: c => MOVES['razor-leaf'](c),
    electric: c => zap(c, 2), psychic: c => psychic(c, { small: true }), ice: c => MOVES['ice-beam'](c),
    dragon: c => orbShot(c, { color: '#9a78ff', dark: '#3a1ad8' }), dark: c => orbShot(c, { color: '#6a4a6a', dark: '#120812' })
  };

  /* ---------- status, stat and heal effects ---------- */
  function status(side, code) {
    const p = centre(side);
    if (code === 'par') return Promise.all([glow(p, '#ffe94a', 16), burst(p, { colors: ['#ffe94a', '#fff'], n: 10, dist: 8, size: 1.6, r: '0', stretch: true }), bolt({ x: p.x - 6, y: p.y - 8 }, { x: p.x + 5, y: p.y + 6 }, { width: .9 })]);
    if (code === 'brn') return Promise.all([glow(p, '#ff6a1a', 16), rise(p, { n: 6, bg: orbBg('#fff0a0', '#e8561a'), size: 2.4, ms: 800 })]);
    if (code === 'psn' || code === 'tox') return rise(p, { n: 6, bg: orbBg('#e8a0e8', '#a040a0'), size: 2.2, ms: 900 });
    if (code === 'slp') return rise(p, { ch: 'Z', color: '#e8e8ff', n: 3, size: 3, dist: 12, ms: 1100 });
    if (code === 'frz') return Promise.all([glow(p, '#78d2f0', 20, 600), burst(p, { colors: ['#fff', '#bff0ff'], n: 12, dist: 9, size: 2, r: '0' })]);
    if (code === 'conf') return rise(p, { ch: '★', color: '#ffd23a', n: 4, size: 2.6, dist: 5, ms: 1000, spread: 7 });
    return Promise.resolve();
  }
  const stat = (side, dir) => rise(centre(side), { ch: dir === 'up' ? '▲' : '▼', color: dir === 'up' ? '#ff6b4a' : '#4aa3ff', n: 3, size: 3, dir, down: dir === 'down', spread: 6, ms: 900 });
  const heal = side => Promise.all([glow(centre(side), '#5ae678', 18, 600), rise(centre(side), { ch: '+', color: '#5ae678', n: 5, size: 3, ms: 900 })]);

  /* ---------- public API ---------- */
  const safe = fn => {
    try {
      if (document.hidden || !Element.prototype.animate) return Promise.resolve();
      measure();
      return Promise.resolve(fn()).catch(e => console.error('FX', e));
    } catch (e) { console.error('FX', e); return Promise.resolve(); }
  };
  async function playMove(side, name, type, atk, miss) {
    const c = context(side, side === 'me' ? 'opp' : 'me');
    if (miss && atk) return missFx(c);
    const fn = MOVES[name] || (atk ? (TYPE_FX[type] || TYPE_FX.normal) : null);
    if (fn) await fn(c);
  }
  function test(name, type = 'normal', from = 'me', atk = true, miss = false) {
    $f('select').classList.add('hidden'); $f('battle').classList.remove('hidden');
    ['me', 'opp'].forEach((s, i) => { const el = spr(s); if (!el.getAttribute('src') && typeof ART === 'function') el.src = ART(i ? 25 : 6); });
    return safe(() => playMove(from, name, type, atk, miss));
  }
  return {
    move: (side, name, type, atk, miss) => safe(() => playMove(side, name, type, atk, miss)),
    status: (side, code) => safe(() => status(side, code)),
    stat: (side, dir) => safe(() => stat(side, dir)),
    heal: side => safe(() => heal(side)),
    test
  };
})();