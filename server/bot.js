const pokemonData = require('../data/pokemon.json');
const { getEffectiveness } = require('./typeChart');
const { isSpecial, stageMult } = require('./damage');

const FIXED = { 'seismic-toss': 50, 'night-shade': 50, 'dragon-rage': 40, 'sonic-boom': 20 };
const SELF_KO = ['explosion', 'self-destruct'];
const STAT_KEY = { attack: 'atk', defense: 'def', 'special-attack': 'spa', 'special-defense': 'spd', speed: 'spe', accuracy: 'acc', evasion: 'eva' };
const isDamaging = m => !!m.power || !!FIXED[m.name] || m.name === 'super-fang' || m.category === 'ohko';
const pick = a => a[Math.floor(Math.random() * a.length)];
const bst = p => Object.values(p.stats).reduce((a, b) => a + b, 0);

const MIN_BST = { easy: 300, normal: 380, hard: 450 };
const NOISE = { easy: 0, normal: 0.25, hard: 0.08 };

// random team of Pokémon ids
function makeBotTeam(size, level = 'normal') {
  const min = MIN_BST[level] || 380;
  const pool = Object.values(pokemonData).filter(p => p.id !== 132 && bst(p) >= min).map(p => p.id);
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return pool.slice(0, Math.max(1, Math.min(6, size)));
}

// how good is this move right now? (roughly: fraction of the target's HP it removes)
function scoreMove(b, s, me, foe, m) {
  const hpFrac = me.hp / me.maxHp, n = m.name;
  if (n === 'dream-eater' && foe.status !== 'slp') return 0;

  if (isDamaging(m)) {
    const eff = getEffectiveness(m.type, foe.types);
    if (eff === 0) return 0;
    const acc = (m.accuracy == null ? 100 : m.accuracy) / 100;
    if (m.category === 'ohko') return 0.25;
    if (FIXED[n]) return Math.min(1, FIXED[n] / foe.hp) * acc;
    if (n === 'super-fang') return 0.5 * acc;

    const sp = isSpecial(m.type), ak = sp ? 'spa' : 'atk', dk = sp ? 'spd' : 'def';
    const A = me.stats[ak] * stageMult(me.stages[ak]);
    const D = Math.max(1, foe.stats[dk] * stageMult(foe.stages[dk]));
    let dmg = Math.floor(22 * m.power * A / D / 50) + 2;
    if (me.status === 'brn' && !sp) dmg /= 2;
    if (me.types.includes(m.type)) dmg *= 1.5;
    dmg *= eff;
    const hits = m.maxHits > 1 ? (m.minHits === m.maxHits ? m.minHits : 3) : 1;
    dmg *= hits * 0.925;
    if (SELF_KO.includes(n)) dmg *= 2;

    let score = (Math.min(dmg, foe.hp) / foe.hp) * acc;
    if (dmg >= foe.hp) score += 0.5 * acc + (m.priority > 0 ? 0.3 : 0); // finishing blow
    if (SELF_KO.includes(n)) score *= hpFrac < 0.3 ? 1 : 0.25;
    if (n === 'hyper-beam') score *= 0.7;
    if (m.drain < 0) score *= 0.9;
    if (m.drain > 0 && hpFrac < 0.6) score *= 1.15;
    if (m.ailment !== 'none' && m.ailmentChance && !foe.status) score += 0.04;
    return score;
  }

  if (n === 'splash') return 0;
  if (n === 'rest') return hpFrac < 0.45 && me.status !== 'slp' ? 0.75 : 0;
  if (n === 'leech-seed') return !foe.seeded && !foe.types.includes('grass') ? 0.45 : 0;
  if (n === 'reflect') return b.sides[s].reflect > 0 ? 0 : 0.3;
  if (n === 'light-screen') return b.sides[s].lightScreen > 0 ? 0 : 0.3;
  if (n === 'haze') return Object.values(foe.stages).some(v => v >= 2) || Object.values(me.stages).some(v => v <= -2) ? 0.5 : 0;
  if (m.category === 'heal' && m.healing > 0) return hpFrac < 0.5 ? 0.8 : hpFrac < 0.75 ? 0.3 : 0;
  if (m.category === 'swagger') return foe.confused > 0 ? 0 : 0.3;

  if (m.category === 'ailment') {
    if (m.ailment === 'confusion') return foe.confused > 0 ? 0 : 0.35;
    if (foe.status) return 0;
    if (n === 'thunder-wave' && getEffectiveness('electric', foe.types) === 0) return 0;
    if (m.ailment === 'burn' && foe.types.includes('fire')) return 0;
    if (m.ailment === 'poison' && (foe.types.includes('poison') || foe.types.includes('steel'))) return 0;
    return { sleep: 0.65, paralysis: 0.5, burn: 0.4, poison: 0.4, freeze: 0.5 }[m.ailment] ?? 0.2;
  }

  if (m.statChanges && m.statChanges.length) {
    const self = String(m.target).startsWith('user');
    const sc = m.statChanges[0], cur = (self ? me : foe).stages[STAT_KEY[sc.stat]];
    if (self && sc.change > 0) return cur < 2 ? 0.35 - cur * 0.08 : 0;
    if (!self && sc.change < 0) return cur > -2 ? 0.25 : 0;
  }
  return 0.05;
}

const threat = (foeTypes, p) => Math.max(...foeTypes.map(t => getEffectiveness(t, p.types)));
const switchScore = (p, foe) => Math.max(...p.types.map(t => getEffectiveness(t, foe.types))) - threat(foe.types, p) + p.hp / p.maxHp;

// sometimes leave a bad type matchup
function considerSwitch(b, s, level) {
  const me = b.active(s), foe = b.active(1 - s);
  if (threat(foe.types, me) < 2) return null;
  if (Math.random() > (level === 'hard' ? 0.5 : 0.2)) return null;
  const options = b.sides[s].team
    .map((p, i) => ({ p, i }))
    .filter(x => x.i !== b.sides[s].active && x.p.hp > 0 && threat(foe.types, x.p) <= 1);
  if (!options.length) return null;
  options.sort((x, y) => switchScore(y.p, foe) - switchScore(x.p, foe));
  return options[0].i;
}

function botAction(b, s, level = 'normal') {
  const me = b.active(s), foe = b.active(1 - s);
  const usable = me.moves.map((m, i) => ({ m, i })).filter(x => x.m.pp > 0);
  if (!usable.length || me.recharge) return { type: 'move', index: 0 };

  if (level !== 'easy') {
    const sw = considerSwitch(b, s, level);
    if (sw !== null) return { type: 'switch', index: sw };
  }
  if (level === 'easy' && Math.random() < 0.6) return { type: 'move', index: pick(usable).i };

  const noise = NOISE[level] ?? 0.25;
  let best = null, bestScore = 0;
  for (const u of usable) {
    const sc = scoreMove(b, s, me, foe, u.m) * (1 + (Math.random() * 2 - 1) * noise);
    if (sc > bestScore) { best = u; bestScore = sc; }
  }
  return { type: 'move', index: (best || pick(usable)).i };
}

// after a faint: which Pokémon to send out
function botPickSwitch(b, s, level = 'normal') {
  const foe = b.active(1 - s);
  const alive = b.sides[s].team.map((p, i) => ({ p, i })).filter(x => x.p.hp > 0 && x.i !== b.sides[s].active);
  if (!alive.length) return 0;
  if (level === 'easy') return pick(alive).i;
  alive.sort((x, y) => switchScore(y.p, foe) - switchScore(x.p, foe));
  return alive[0].i;
}

module.exports = { botAction, botPickSwitch, makeBotTeam };