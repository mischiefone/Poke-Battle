// a private id for this tab, so the server can recognise us after a disconnect
let token = sessionStorage.getItem('pb_token');
if (!token) {
  token = (window.crypto && crypto.randomUUID) ? crypto.randomUUID() : Math.random().toString(36).slice(2) + Date.now().toString(36);
  sessionStorage.setItem('pb_token', token);
}
const socket = io({ auth: { token } });
const $ = id => document.getElementById(id);
const pretty = s => s.replace(/-/g, ' ');
const SPRITES = 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/';
const ART = id => `${SPRITES}other/official-artwork/${id}.png`;
const ICON = id => `${SPRITES}${id}.png`;

const TYPE_COLORS = {
  normal: '#A8A878', fire: '#F08030', water: '#6890F0', electric: '#F8D030', grass: '#78C850',
  ice: '#98D8D8', fighting: '#C03028', poison: '#A040A0', ground: '#E0C068', flying: '#A890F0',
  psychic: '#F85888', bug: '#A8B820', rock: '#B8A038', ghost: '#705898', dragon: '#7038F8',
  dark: '#705848', steel: '#B8B8D0'
};
const chip = t => `<span class="chip" style="background:${TYPE_COLORS[t]}">${t}</span>`;
const sleep = ms => document.hidden ? Promise.resolve() : new Promise(r => setTimeout(r, ms));
function anim(el, cls) { el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls); }

/* =============== TEAM SELECT =============== */
let allPokemon = [];
let team = [];          // [{ id, moves: [names] }]
const moveCache = {};   // id -> promise of { moves, defaults }
let editing = null;     // the Pokémon whose moves are being edited

fetch('/api/pokemon').then(r => r.json()).then(list => { allPokemon = list; renderGrid(); });
renderSlots();

function setInfo(html) { $('info').innerHTML = html; }
const inTeam = id => team.some(t => t.id === id);

function loadMoves(id) {
  if (!moveCache[id]) {
    moveCache[id] = fetch('/api/moves/' + id).then(r => { if (!r.ok) throw new Error('bad'); return r.json(); })
      .catch(e => { delete moveCache[id]; throw e; });
  }
  return moveCache[id];
}

function renderGrid() {
  const q = $('search').value.trim().toLowerCase();
  $('grid').innerHTML = '';
  allPokemon
    .filter(p => !q || p.name.includes(q) || String(p.id) === q)
    .forEach(p => {
      const d = document.createElement('div');
      d.className = 'card' + (inTeam(p.id) ? ' picked' : '');
      d.dataset.id = p.id;
      d.innerHTML = `<img loading="lazy" src="${ICON(p.id)}" alt="">
        <div class="num">#${String(p.id).padStart(3, '0')}</div>
        <div class="nm">${pretty(p.name)}</div>
        <div>${p.types.map(chip).join('')}</div>`;
      d.onclick = () => toggle(p.id);
      $('grid').appendChild(d);
    });
}

function markCards() {
  document.querySelectorAll('.card').forEach(c => c.classList.toggle('picked', inTeam(Number(c.dataset.id))));
}

function toggle(id) {
  const i = team.findIndex(t => t.id === id);
  if (i >= 0) team.splice(i, 1);
  else if (team.length < 6) {
    const entry = { id, moves: [] };
    team.push(entry);
    loadMoves(id)
      .then(d => { if (!entry.moves.length) entry.moves = d.defaults.slice(); renderSlots(); })
      .catch(() => setInfo('Could not load moves. Check your connection.'));
  } else return setInfo('Your team is full (max 6). Click a slot below to edit or remove one.');
  setInfo('');
  markCards();
  renderSlots();
}

function renderSlots() {
  $('slots').innerHTML = '';
  for (let i = 0; i < 6; i++) {
    const s = document.createElement('div'), t = team[i];
    s.className = 'slot' + (t ? ' filled' : '');
    if (t) {
      s.title = 'Click to choose moves';
      s.innerHTML = `<img src="${ICON(t.id)}" alt=""><span class="cnt">${t.moves.length || '…'}</span>`;
      s.onclick = () => openEditor(i);
    }
    $('slots').appendChild(s);
  }
}

/* ----- move picker ----- */
async function openEditor(i) {
  const t = team[i];
  $('editor').classList.remove('hidden');
  $('edList').innerHTML = '';
  $('edPicked').innerHTML = '';
  $('edHint').textContent = '';
  const p = allPokemon.find(x => x.id === t.id);
  $('edImg').src = ART(t.id);
  $('edName').textContent = pretty(p.name);
  $('edTypes').innerHTML = p.types.map(chip).join('');
  $('edCount').textContent = 'Loading moves...';
  let data;
  try { data = await loadMoves(t.id); }
  catch (e) { closeEditor(); return setInfo('Could not load moves. Check your connection.'); }
  editing = { index: i, data, picked: t.moves.length ? t.moves.slice() : data.defaults.slice() };
  buildList();
  refreshEditor();
}

function buildList() {
  $('edList').innerHTML = '';
  editing.data.moves.forEach(m => {
    const b = document.createElement('button');
    b.className = 'mv';
    b.dataset.name = m.name;
    b.style.setProperty('--c', TYPE_COLORS[m.type]);
    b.innerHTML = `<div class="mvTop"><span class="mvName">${pretty(m.name)}</span>${chip(m.type)}</div>
      <div class="mvStats"><span>${m.kind}</span><span>Pow ${m.power ?? '—'}</span><span>Acc ${m.accuracy ?? '—'}</span><span>PP ${m.pp}</span></div>
      <div class="mvNote">${m.notes.join(' · ')}</div>`;
    b.onclick = () => {
      const picked = editing.picked, at = picked.indexOf(m.name);
      if (at >= 0) picked.splice(at, 1);
      else if (picked.length < 4) picked.push(m.name);
      else { $('edHint').textContent = 'You already have 4 moves. Remove one first.'; return; }
      $('edHint').textContent = '';
      refreshEditor();
    };
    $('edList').appendChild(b);
  });
}

function refreshEditor() {
  const { picked, data } = editing;
  $('edCount').textContent = `${picked.length} / 4 moves chosen`;
  $('edPicked').innerHTML = '';
  for (let i = 0; i < 4; i++) {
    const n = picked[i], d = document.createElement('div');
    if (n) {
      const m = data.moves.find(x => x.name === n);
      d.className = 'pslot';
      d.style.setProperty('--c', TYPE_COLORS[m.type]);
      d.innerHTML = `<b>${pretty(n)}</b><small>${m.type} · PP ${m.pp}</small>`;
      d.onclick = () => { picked.splice(i, 1); $('edHint').textContent = ''; refreshEditor(); };
    } else { d.className = 'pslot empty'; d.textContent = 'Empty'; }
    $('edPicked').appendChild(d);
  }
  $('edList').querySelectorAll('.mv').forEach(b => b.classList.toggle('on', picked.includes(b.dataset.name)));
}

function closeEditor() { $('editor').classList.add('hidden'); editing = null; }

$('edCancel').onclick = closeEditor;
$('edAuto').onclick = () => { if (!editing) return; editing.picked = editing.data.defaults.slice(); refreshEditor(); };
$('edRemove').onclick = () => {
  if (!editing) return;
  team.splice(editing.index, 1);
  closeEditor(); markCards(); renderSlots();
};
$('edDone').onclick = () => {
  if (!editing) return;
  if (!editing.picked.length && editing.data.moves.length) return ($('edHint').textContent = 'Pick at least 1 move.');
  team[editing.index].moves = editing.picked.slice();
  closeEditor(); renderSlots();
};

$('search').oninput = renderGrid;
$('codeInput').oninput = e => e.target.value = e.target.value.toUpperCase();

// make sure every Pokémon on the team has its moves loaded, then build what the server needs
async function readyTeam() {
  if (!team.length) { setInfo('Pick at least 1 Pokémon first.'); return null; }
  try {
    await Promise.all(team.map(t => loadMoves(t.id).then(d => { if (!t.moves.length) t.moves = d.defaults.slice(); })));
  } catch (e) { setInfo('Could not load moves. Check your connection.'); return null; }
  return team.map(t => ({ id: t.id, moves: t.moves }));
}

$('createBtn').onclick = async () => {
  const payload = await readyTeam();
  if (!payload) return;
  socket.emit('createRoom', payload, r => {
        if (r.error) return setInfo(r.error);
    sessionStorage.setItem('pb_room', r.code);
    $('createBtn').disabled = true;
    $('joinBtn').disabled = true;
    setInfo(`Room code: <b style="font-size:22px;letter-spacing:3px">${r.code}</b> &nbsp; Send it to your friend. Waiting for them to join...`);
  });
};

$('joinBtn').onclick = async () => {
  const code = $('codeInput').value.trim();
  if (code.length < 6) return setInfo('Type the 6-letter room code.');
  const payload = await readyTeam();
  if (!payload) return;
    socket.emit('joinRoom', code, payload, r => {
    if (r.error) setInfo(r.error); else sessionStorage.setItem('pb_room', r.code);
  });
};
$('soloBtn').onclick = async () => {
  const payload = await readyTeam();
  if (!payload) return;
    socket.emit('soloStart', payload, $('botLevel').value, r => {
    if (r && r.error) setInfo(r.error); else if (r) sessionStorage.setItem('pb_room', r.code);
  });
};

/* =============== BATTLE =============== */
let shown = null;        // what is currently drawn: { me, opp }
let currentState = null; // latest state from the server
let jingled = false;
let chain = Promise.resolve();

socket.on('update', data => {
  chain = chain.then(() => play(data)).catch(err => {
    console.error(err);
    shown = { me: { ...data.state.you[data.state.active] }, opp: { ...data.state.opp } };
    drawSide('me'); drawSide('opp');
    showControls(data.state);
  });
});

socket.on('waiting', () => { $('msg').textContent = 'Waiting for the opponent...'; });
socket.on('errorMsg', m => { alert(m); if (currentState) showControls(currentState); });

/* ----- reconnect and rematch ----- */
let awayTimer = null;
function showBar(text) { $('awayBar').textContent = text; $('awayBar').classList.remove('hidden'); }
function hideBar() { clearInterval(awayTimer); $('awayBar').classList.add('hidden'); }

socket.on('opponentLeft', () => {
  sessionStorage.removeItem('pb_room');
  alert('Your opponent left the game.');
  location.reload();
});

socket.on('opponentAway', secs => {
  clearInterval(awayTimer);
  let left = secs;
  const tick = () => showBar(`Your opponent lost connection. Waiting for them to return (${left}s)...`);
  tick();
  awayTimer = setInterval(() => { left = Math.max(0, left - 1); tick(); }, 1000);
});
socket.on('opponentBack', hideBar);

socket.on('disconnect', () => {
  if (!$('battle').classList.contains('hidden')) showBar('Connection lost. Reconnecting...');
});

// runs on the first connection and after every reconnect
socket.on('connect', () => {
  hideBar();
  const code = sessionStorage.getItem('pb_room');
  if (!code) return;
  socket.emit('rejoin', code, r => {
    if (!r || r.error) {
      sessionStorage.removeItem('pb_room');
      if (!$('battle').classList.contains('hidden')) { alert('This battle has ended.'); location.reload(); }
      return;
    }
    if (!r.started) { // still waiting for a friend in the lobby
      $('createBtn').disabled = true; $('joinBtn').disabled = true;
      setInfo(`Room code: <b style="font-size:22px;letter-spacing:3px">${code}</b> &nbsp; Send it to your friend. Waiting for them to join...`);
    }
  });
});

// when you come back to the tab, reconnect straight away
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && !socket.connected) socket.connect();
});

socket.on('restore', data => { chain = chain.then(() => restore(data)); });
function restore({ state, waiting, rematchSent, rematchAsked }) {
  $('select').classList.add('hidden');
  $('battle').classList.remove('hidden');
  $('result').classList.add('hidden');
  closePanels();
  shown = { me: { ...state.you[state.active] }, opp: { ...state.opp } };
  drawSide('me'); drawSide('opp');
  showControls(state);
    if (!state.winner) SFX.music(true);
  $('btnRematch').disabled = !!rematchSent;
  $('rematchNote').textContent = rematchSent ? 'Waiting for your opponent...' : rematchAsked ? 'Your opponent wants a rematch!' : '';
  if (waiting && !state.winner && !state.needSwitch && !state.oppNeedSwitch) {
    $('menu').classList.add('locked');
    $('msg').textContent = 'Waiting for the opponent...';
  }
}

$('btnRematch').onclick = () => { $('btnRematch').disabled = true; socket.emit('rematch'); };
$('btnLeave').onclick = () => { socket.emit('leaveRoom'); sessionStorage.removeItem('pb_room'); location.reload(); };
socket.on('rematchAsked', () => { $('rematchNote').textContent = 'Your opponent wants a rematch!'; });
socket.on('rematchWait', () => { $('rematchNote').textContent = 'Waiting for your opponent...'; });
socket.on('newGame', () => {
  chain = chain.then(() => {
    shown = null;
        jingled = false;
    $('result').classList.add('hidden');
    $('btnRematch').disabled = false;
    $('rematchNote').textContent = '';
        
  });
});

function setBar(key, hp, max) {
  const pct = Math.max(0, (hp / max) * 100);
  const f = $(key + 'Bar');
  f.style.width = pct + '%';
  f.className = 'fill ' + (pct > 50 ? 'green' : pct > 20 ? 'yellow' : 'red');
}

function drawSide(key) {
  const STATUS_TEXT = { par: 'PAR', brn: 'BRN', psn: 'PSN', tox: 'PSN', slp: 'SLP', frz: 'FRZ' };
  function drawBadges(key) {
  const p = shown[key];
  const el = $(key + 'Status');
  el.className = 'badge' + (p.status ? ' ' + p.status : ' hidden');
  el.textContent = p.status ? STATUS_TEXT[p.status] : '';
  $(key + 'Conf').classList.toggle('hidden', !p.conf);
}
  const p = shown[key];
  $(key + 'Name').textContent = pretty(p.name);
  setBar(key, p.hp, p.maxHp);
  if (key === 'me') $('meNum').textContent = `${Math.max(0, p.hp)} / ${p.maxHp}`;
  const img = $(key + 'Sprite');
  if (img.dataset.id !== String(p.id)) { img.dataset.id = p.id; img.src = ART(p.id); }
  img.classList.toggle('faint', p.hp <= 0);
  drawBadges(key);
}

function typeText(text) {  
  if (document.hidden) { $('msg').textContent = text; return Promise.resolve(); }
  return new Promise(res => {
    const el = $('msg');
    el.textContent = '';
    let i = 0;
    const t = setInterval(() => {
      el.textContent = text.slice(0, ++i);
      if (i >= text.length) { clearInterval(t); res(); }
    }, 18);
  });
}

// apply one battle message to the screen (animations, HP bars, switches)
let lastAtk = false;
function applyEntry(e) {
  const k = v => (v === 'you' ? 'me' : 'opp');
  const jobs = [];

  if (e.use) {
    lastAtk = !!e.atk && !e.miss && e.eff !== 'none';
    SFX.move(k(e.use), e.mname, e.mtype, e.atk, e.miss, e.eff);
    jobs.push(FX.move(k(e.use), e.mname, e.mtype, e.atk, e.miss));
  }
  if (e.hit) {
    const key = k(e.hit);
    const before = shown[key].hp / shown[key].maxHp;
    shown[key].hp = e.hp;
    setBar(key, e.hp, shown[key].maxHp);
    if (key === 'me') $('meNum').textContent = `${e.hp} / ${shown.me.maxHp}`;
    anim($(key + 'Sprite'), 'hit');
    if (lastAtk) lastAtk = false; else SFX.hurt(key); // burn, poison, recoil, confusion...
    if (key === 'me' && e.hp > 0 && e.hp / shown.me.maxHp <= .2 && before > .2) SFX.lowHp();
  }
  if (e.faint) {
    const key = k(e.faint);
    $(key + 'Sprite').classList.add('faint');
    SFX.faint(key, shown[key].id);
  }
  if (e.sent) {
    const key = k(e.sent);
    shown[key] = { ...e.mon };
    drawSide(key);
    anim($(key + 'Sprite'), 'enter');
    SFX.send(key, e.mon.id, /withdrew/i.test(e.text));
  }
  if (e.heal) {
    const key = k(e.heal);
    shown[key].hp = e.hp;
    setBar(key, e.hp, shown[key].maxHp);
    if (key === 'me') $('meNum').textContent = `${e.hp} / ${shown.me.maxHp}`;
    jobs.push(FX.heal(key));
    SFX.heal(key);
  }
  if (e.status) {
    const key = k(e.status);
    shown[key].status = e.value;
    drawBadges(key);
    if (e.value) jobs.push(FX.status(key, e.value));
    SFX.status(key, e.value); // a null value plays the "cured" sound
  }
  if (e.conf) {
    const key = k(e.conf);
    shown[key].conf = e.value;
    drawBadges(key);
    if (e.value) { jobs.push(FX.status(key, 'conf')); SFX.status(key, 'conf'); }
  }
  if (e.stat) {
    jobs.push(FX.stat(k(e.stat), e.dir));
    SFX.stat(k(e.stat), e.dir);
  }

  // no animation may hold up the battle for more than 3.6 seconds
  return Promise.race([Promise.all(jobs), new Promise(r => setTimeout(r, 3600))]);
}

async function play({ log, state }) {
  $('select').classList.add('hidden');
  $('battle').classList.remove('hidden');
  $('menu').classList.add('locked');
  closePanels();

  if (!shown) {
    shown = { me: { ...state.you[state.active] }, opp: { ...state.opp } };
    drawSide('me'); drawSide('opp');
    anim($('meSprite'), 'enter'); anim($('oppSprite'), 'enter');
        SFX.start();
    SFX.music(true);
    SFX.send('me', state.you[state.active].id, false);
    setTimeout(() => SFX.send('opp', state.opp.id, false), 450);
  }

     for (let i = 0; i < log.length; i++) {
    const e = log[i];
    if (e.use) { // look at the messages that follow: did it miss? was it super effective?
      e.eff = null;
      for (let j = i + 1; j < log.length && !log[j].use; j++) {
        const x = log[j].text;
        if (/missed/i.test(x)) { e.miss = true; break; }
        if (/doesn't affect/i.test(x)) e.eff = 'none';
        else if (/critical hit/i.test(x)) e.eff = 'crit';
        else if (/super effective/i.test(x) && e.eff !== 'crit') e.eff = 'super';
        else if (/not very effective/i.test(x) && !e.eff) e.eff = 'weak';
      }
    }
    const fx = applyEntry(e);
    await typeText(e.text);
    await fx;
    await sleep(e.use ? 250 : 750);
  }

  // make sure the screen matches the real state
  shown = { me: { ...state.you[state.active] }, opp: { ...state.opp } };
  drawSide('me'); drawSide('opp');
  showControls(state);
}

function closePanels() {
  $('movePanel').classList.add('hidden');
  $('teamPanel').classList.add('hidden');
}

function prompt() {
  const me = currentState.you[currentState.active];
  $('msg').textContent = `What will ${pretty(me.name)} do?`;
}

function showControls(state) {
  currentState = state;
  closePanels();
  $('oppLeft').textContent = `${state.opp.remaining} Pokémon left`;

  if (state.winner) {
    $('msg').textContent = state.winner === 'you' ? 'You won the battle!' : 'You lost the battle...';
    $('resultText').textContent = state.winner === 'you' ? '🏆 You won!' : 'You lost...';
    $('result').classList.remove('hidden');
    if (!jingled) { jingled = true; SFX.music(false); if (state.winner === 'you') SFX.win(); else SFX.lose(); }
    return;
  }
  if (state.needSwitch) {
    $('msg').textContent = 'Choose your next Pokémon!';
    openTeam(true);
    return;
  }
  if (state.oppNeedSwitch) {
    $('msg').textContent = 'Waiting for the opponent to choose a Pokémon...';
    return;
  }
  prompt();
  $('menu').classList.remove('locked');
}

function send(action) {
  $('menu').classList.add('locked');
  closePanels();
  socket.emit('action', action);
}

/* ----- menu buttons ----- */
$('btnFight').onclick = () => {
  const me = currentState.you[currentState.active];
  $('moveList').innerHTML = '';

  if (!me.moves.some(m => m.pp > 0)) { // out of PP: only Struggle is left
    const b = document.createElement('button');
    b.className = 'move';
    b.style.setProperty('--c', '#A8A878');
    b.innerHTML = '<span>Struggle</span><small>No PP left · hurts you too</small>';
    b.onclick = () => send({ type: 'move', index: 0 });
    $('moveList').appendChild(b);
  } else {
    me.moves.forEach((m, i) => {
      const b = document.createElement('button');
      b.className = 'move' + (m.pp > 0 && m.pp <= m.maxPp / 4 ? ' low' : '');
      b.disabled = m.pp <= 0;
      b.style.setProperty('--c', TYPE_COLORS[m.type]);
      b.innerHTML = `<span>${pretty(m.name)}</span><small>${m.type} · pow ${m.power ?? '-'} · PP ${m.pp}/${m.maxPp}</small>`;
      b.onclick = () => send({ type: 'move', index: i });
      $('moveList').appendChild(b);
    });
  }
  $('movePanel').classList.remove('hidden');
};
$('btnBackMoves').onclick = () => $('movePanel').classList.add('hidden');

$('btnMon').onclick = () => openTeam(false);
$('btnBackTeam').onclick = () => $('teamPanel').classList.add('hidden');

$('btnBag').onclick = () => flash('You have no items!');
$('btnRun').onclick = () => flash("You can't run from a trainer battle!");
function flash(text) {
  $('msg').textContent = text;
  setTimeout(() => { if (!$('menu').classList.contains('locked')) prompt(); }, 1500);
}

function openTeam(forced) {
  $('teamList').innerHTML = '';
  currentState.you.forEach((p, i) => {
    const b = document.createElement('button');
    b.className = 'member';
    b.disabled = p.hp <= 0 || i === currentState.active;
    const pct = (p.hp / p.maxHp) * 100;
    const color = pct > 50 ? 'green' : pct > 20 ? 'yellow' : 'red';
    b.innerHTML = `<img src="${ICON(p.id)}" alt="">
      <div class="mi">${pretty(p.name)}${i === currentState.active ? ' (in battle)' : ''}
        <div class="bar"><div class="fill ${color}" style="width:${pct}%"></div></div></div>
      <div class="num">${p.hp} / ${p.maxHp}</div>`;
    b.onclick = () => send({ type: 'switch', index: i });
    $('teamList').appendChild(b);
  });
  $('btnBackTeam').classList.toggle('hidden', forced);
  $('teamPanel').classList.remove('hidden');
}
