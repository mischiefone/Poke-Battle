const socket = io();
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
let team = [];

fetch('/api/pokemon').then(r => r.json()).then(list => { allPokemon = list; renderGrid(); });
renderSlots();

function setInfo(html) { $('info').innerHTML = html; }

function renderGrid() {
  const q = $('search').value.trim().toLowerCase();
  $('grid').innerHTML = '';
  allPokemon
    .filter(p => !q || p.name.includes(q) || String(p.id) === q)
    .forEach(p => {
      const d = document.createElement('div');
      d.className = 'card' + (team.includes(p.id) ? ' picked' : '');
      d.innerHTML = `<img loading="lazy" src="${ICON(p.id)}" alt="">
        <div class="num">#${String(p.id).padStart(3, '0')}</div>
        <div class="nm">${pretty(p.name)}</div>
        <div>${p.types.map(chip).join('')}</div>`;
      d.onclick = () => toggle(p.id, d);
      $('grid').appendChild(d);
    });
}

function toggle(id, el) {
  const i = team.indexOf(id);
  if (i >= 0) team.splice(i, 1);
  else if (team.length < 6) team.push(id);
  else return setInfo('Your team is full (max 6). Click one in the bottom bar to remove it.');
  setInfo('');
  el.classList.toggle('picked', team.includes(id));
  renderSlots();
}

function renderSlots() {
  $('slots').innerHTML = '';
  for (let i = 0; i < 6; i++) {
    const s = document.createElement('div');
    s.className = 'slot' + (team[i] ? ' filled' : '');
    if (team[i]) {
      s.innerHTML = `<img src="${ICON(team[i])}" alt="">`;
      s.onclick = () => { team.splice(i, 1); renderSlots(); renderGrid(); };
    }
    $('slots').appendChild(s);
  }
}

$('search').oninput = renderGrid;
$('codeInput').oninput = e => e.target.value = e.target.value.toUpperCase();

$('createBtn').onclick = () => {
  if (!team.length) return setInfo('Pick at least 1 Pokémon first.');
  socket.emit('createRoom', team, r => {
    if (r.error) return setInfo(r.error);
    $('createBtn').disabled = true;
    $('joinBtn').disabled = true;
    setInfo(`Room code: <b style="font-size:22px;letter-spacing:3px">${r.code}</b> &nbsp; Send it to your friend. Waiting for them to join...`);
  });
};

$('joinBtn').onclick = () => {
  if (!team.length) return setInfo('Pick at least 1 Pokémon first.');
  const code = $('codeInput').value.trim();
  if (code.length < 6) return setInfo('Type the 6-letter room code.');
  socket.emit('joinRoom', code, team, r => { if (r.error) setInfo(r.error); });
};

/* =============== BATTLE =============== */
let shown = null;        // what is currently drawn: { me, opp }
let currentState = null; // latest state from the server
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
socket.on('opponentLeft', () => { alert('Your opponent left the game.'); location.reload(); });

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
function applyEntry(e) {
  const k = v => (v === 'you' ? 'me' : 'opp');
  const jobs = [];

  if (e.use) jobs.push(FX.move(k(e.use), e.mname, e.mtype, e.atk, e.miss));
  if (e.hit) {
    const key = k(e.hit);
    shown[key].hp = e.hp;
    setBar(key, e.hp, shown[key].maxHp);
    if (key === 'me') $('meNum').textContent = `${e.hp} / ${shown.me.maxHp}`;
    anim($(key + 'Sprite'), 'hit');
  }
  if (e.faint) $(k(e.faint) + 'Sprite').classList.add('faint');
  if (e.sent) {
    const key = k(e.sent);
    shown[key] = { ...e.mon };
    drawSide(key);
    anim($(key + 'Sprite'), 'enter');
  }
  if (e.heal) {
    const key = k(e.heal);
    shown[key].hp = e.hp;
    setBar(key, e.hp, shown[key].maxHp);
    if (key === 'me') $('meNum').textContent = `${e.hp} / ${shown.me.maxHp}`;
    jobs.push(FX.heal(key));
  }
  if (e.status) {
    const key = k(e.status);
    shown[key].status = e.value;
    drawBadges(key);
    if (e.value) jobs.push(FX.status(key, e.value));
  }
  if (e.conf) {
    const key = k(e.conf);
    shown[key].conf = e.value;
    drawBadges(key);
    if (e.value) jobs.push(FX.status(key, 'conf'));
  }
  if (e.stat) jobs.push(FX.stat(k(e.stat), e.dir));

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
  }

    for (let i = 0; i < log.length; i++) {
    const e = log[i];
    if (e.use) { // did this move miss? look at the messages that follow it
      for (let j = i + 1; j < log.length && !log[j].use; j++) {
        if (/missed/i.test(log[j].text)) { e.miss = true; break; }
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
  me.moves.forEach((m, i) => {
    const b = document.createElement('button');
    b.className = 'move';
    b.style.setProperty('--c', TYPE_COLORS[m.type]);
    b.innerHTML = `<span>${pretty(m.name)}</span><small>${m.type} · power ${m.power ?? '-'}</small>`;
    b.onclick = () => send({ type: 'move', index: i });
    $('moveList').appendChild(b);
  });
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