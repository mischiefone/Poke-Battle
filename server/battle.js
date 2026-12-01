const { calcStats, calcDamage, stageMult, accMult, isSpecial } = require('./damage');
const { getEffectiveness } = require('./typeChart');
const pokemonData = require('../data/pokemon.json');
const movesData = require('../data/moves.json');

const pretty = s => s.replace(/-/g, ' ');
const roll = pct => Math.random() * 100 < pct;
const freshStages = () => ({ atk: 0, def: 0, spa: 0, spd: 0, spe: 0, acc: 0, eva: 0 });
const snap = p => ({ id: p.id, name: p.name, hp: p.hp, maxHp: p.maxHp, status: p.status, conf: p.confused > 0 });

const STAT_KEY = { attack: 'atk', defense: 'def', 'special-attack': 'spa', 'special-defense': 'spd', speed: 'spe', accuracy: 'acc', evasion: 'eva' };
const STAT_NAME = { atk: 'Attack', def: 'Defense', spa: 'Sp. Atk', spd: 'Sp. Def', spe: 'Speed', acc: 'accuracy', eva: 'evasiveness' };
const AILMENT_CODE = { paralysis: 'par', burn: 'brn', poison: 'psn', sleep: 'slp', freeze: 'frz' };
const STATUS_MSG = {
  par: n => `${n} is paralyzed! It may be unable to move!`,
  brn: n => `${n} was burned!`,
  psn: n => `${n} was poisoned!`,
  tox: n => `${n} was badly poisoned!`,
  slp: n => `${n} fell asleep!`,
  frz: n => `${n} was frozen solid!`
};

const FIXED = { 'seismic-toss': 50, 'night-shade': 50, 'dragon-rage': 40, 'sonic-boom': 20 };
const SELF_KO = ['explosion', 'self-destruct'];
// moves we have not built yet (charging, trapping, weather, etc.)
const SKIP = new Set([
  'solar-beam', 'sky-attack', 'razor-wind', 'skull-bash', 'dig', 'fly', 'bounce', 'dive',
  'focus-punch', 'bide', 'counter', 'mirror-coat', 'rollout', 'ice-ball', 'fury-cutter',
  'thrash', 'outrage', 'petal-dance', 'wrap', 'bind', 'fire-spin', 'clamp', 'whirlpool',
  'future-sight', 'doom-desire', 'snore', 'spit-up', 'triple-kick', 'beat-up', 'uproar', 'endeavor'
]);

const isDamaging = m => !!m.power || !!FIXED[m.name] || m.name === 'super-fang' || m.category === 'ohko';

function supported(m) {
  if (SKIP.has(m.name)) return false;
  if (isDamaging(m)) return true;
  if (['leech-seed', 'splash', 'haze', 'reflect', 'light-screen', 'rest'].includes(m.name)) return true;
  if (m.category === 'ailment') return m.ailment in AILMENT_CODE || m.ailment === 'confusion';
  if (m.category === 'swagger') return true;
  if (m.category === 'net-good-stats') return m.statChanges.length > 0;
  if (m.category === 'heal') return m.healing > 0;
  return false;
}

function rollHits(m) {
  if (m.maxHits <= 1) return 1;
  if (m.minHits === m.maxHits) return m.minHits;
  const r = Math.random();
  return r < 0.375 ? 2 : r < 0.75 ? 3 : r < 0.875 ? 4 : 5;
}

function resetVolatile(p) {
  p.stages = freshStages();
  p.confused = 0; p.flinch = false; p.seeded = false; p.recharge = false;
  if (p.status === 'tox') p.toxic = 1;
}
   
// build a level 50 Pokémon: 3 damaging moves + 1 status move when possible
const STRUGGLE = {
  name: 'struggle', type: '???', power: 50, accuracy: null, pp: 1, maxPp: 1, priority: 0,
  target: 'selected-pokemon', category: 'damage', ailment: 'none', ailmentChance: 0, flinchChance: 0,
  statChance: 0, statChanges: [], drain: -25, healing: 0, minHits: 1, maxHits: 1, critRate: 0
};
const hasPP = p => p.moves.some(m => m.pp > 0);

const learnCache = {};
// every supported move this Pokémon learns by level 50
function learnableMoves(id) {
  if (learnCache[id]) return learnCache[id];
  const p = pokemonData[id], list = [];
  if (p) {
    for (const l of p.learnset) {
      const m = movesData[l.move];
      if (l.level <= 50 && m && supported(m) && !list.includes(l.move)) list.push(l.move);
    }
  }
  return (learnCache[id] = list);
}

// 3 damaging moves + 1 status move when possible (used when nothing is chosen)
function defaultMoves(id) {
  const p = pokemonData[id];
  const known = p.learnset
    .filter(l => l.level <= 50 && movesData[l.move] && supported(movesData[l.move]))
    .sort((a, b) => b.level - a.level);
  const uniq = [];
  for (const l of known) if (!uniq.includes(l.move)) uniq.push(l.move);
  const dmg = uniq.filter(n => isDamaging(movesData[n]));
  const other = uniq.filter(n => !isDamaging(movesData[n]));
  const picked = [...dmg.slice(0, 3), ...other.slice(0, 1)];
  for (const n of dmg.slice(3)) if (picked.length < 4) picked.push(n);
  for (const n of other.slice(1)) if (picked.length < 4) picked.push(n);
  return picked;
}

// info shown on the move picker
function moveCard(name) {
  const m = movesData[name], notes = [];
  const self = m.category === 'damage+raise' || String(m.target).startsWith('user');
  if (m.category === 'ohko') notes.push('One-hit KO');
  else if (FIXED[name]) notes.push(`Always deals ${FIXED[name]} damage`);
  if (name === 'super-fang') notes.push("Halves the target's HP");
  if (name === 'false-swipe') notes.push('Leaves the target with 1 HP');
  if (name === 'dream-eater') notes.push('Only works on a sleeping target');
  if (m.maxHits > 1) notes.push(m.minHits === m.maxHits ? `Hits ${m.minHits} times` : `Hits ${m.minHits}-${m.maxHits} times`);
  if (m.priority > 0) notes.push('Moves first');
  if (m.priority < 0) notes.push('Moves last');
  if (m.critRate > 0) notes.push('High critical-hit ratio');
  const AIL = { paralysis: 'paralyze', burn: 'burn', poison: 'poison', sleep: 'put to sleep', freeze: 'freeze', confusion: 'confuse' };
  if (AIL[m.ailment]) notes.push(m.ailmentChance ? `${m.ailmentChance}% chance to ${AIL[m.ailment]}` : `Will ${AIL[m.ailment]} the target`);
  if (m.flinchChance) notes.push(`${m.flinchChance}% chance to flinch`);
  for (const sc of m.statChanges) {
    const chance = m.category.startsWith('damage') && m.statChance && m.statChance < 100 ? `${m.statChance}%: ` : '';
    notes.push(`${chance}${sc.change > 0 ? '+' : ''}${sc.change} ${STAT_NAME[STAT_KEY[sc.stat]]} (${self ? 'user' : 'target'})`);
  }
  if (m.drain > 0) notes.push(`Drains ${m.drain}% of damage dealt`);
  if (m.drain < 0) notes.push(`Recoil: ${-m.drain}% of damage dealt`);
  if (m.healing > 0 && name !== 'rest') notes.push(`Heals ${m.healing}% of max HP`);
  const SP = {
    'hyper-beam': 'Must recharge next turn', explosion: 'User faints', 'self-destruct': 'User faints',
    reflect: 'Halves physical damage for 5 turns', 'light-screen': 'Halves special damage for 5 turns',
    'leech-seed': 'Steals HP every turn', rest: 'Fully heals, then sleeps', haze: 'Resets all stat changes', splash: 'Does nothing'
  };
  if (SP[name]) notes.push(SP[name]);
  const dmg = isDamaging(m);
  return {
    name, type: m.type, power: m.power || null, accuracy: m.accuracy, pp: m.pp,
    kind: dmg ? (isSpecial(m.type) ? 'special' : 'physical') : 'status', notes
  };
}

// build a level 50 Pokémon; "chosen" is a list of move names (optional)
function makePokemon(id, chosen) {
  const p = pokemonData[id];
  const stats = calcStats(p.stats);
  const ok = learnableMoves(id);
  let names = Array.isArray(chosen) ? chosen.filter((n, i) => ok.includes(n) && chosen.indexOf(n) === i).slice(0, 4) : [];
  if (!names.length) names = defaultMoves(id);

  return {
    id: p.id, name: p.name, types: p.types, stats,
    maxHp: stats.hp, hp: stats.hp,
    moves: names.map(n => ({ ...movesData[n], maxPp: movesData[n].pp })),
    status: null, sleep: 0, toxic: 0,
    stages: freshStages(),
    confused: 0, flinch: false, seeded: false, recharge: false
  };
}

class Battle {
  constructor(team1, team2) {
    this.sides = [
      { team: team1, active: 0, reflect: 0, lightScreen: 0 },
      { team: team2, active: 0, reflect: 0, lightScreen: 0 }
    ];
    this.log = [];
    this.winner = null;
    this.needSwitch = [false, false];
    this.moved = [false, false];
    this.selfKo = null;
  }

  active(s) { return this.sides[s].team[this.sides[s].active]; }
  say(msg, extra = {}) { this.log.push({ text: msg, ...extra }); }
  alive(s) { return this.sides[s].team.some(p => p.hp > 0); }
  effSpeed(p) { return Math.floor(p.stats.spe * stageMult(p.stages.spe) * (p.status === 'par' ? 0.25 : 1)); }

  /* ---------- helpers that change HP / status ---------- */
  hurt(s, amount, text) {
    const p = this.active(s);
    p.hp = Math.max(0, p.hp - amount);
    this.say(text || `${pretty(p.name)} has ${p.hp}/${p.maxHp} HP left.`, { hit: s, hp: p.hp });
    if (p.hp <= 0) this.say(`${pretty(p.name)} fainted!`, { faint: s });
  }

  heal(s, amount, text) {
    const p = this.active(s);
    p.hp = Math.min(p.maxHp, p.hp + amount);
    this.say(text, { heal: s, hp: p.hp });
  }

  setStatus(s, code, text) {
    const p = this.active(s);
    p.status = code;
    if (code === 'slp') p.sleep = 2 + Math.floor(Math.random() * 4); // 1-4 turns asleep
    if (code === 'tox') p.toxic = 1;
    this.say(text, { status: s, value: code });
  }

  inflict(s, ailment, move, quiet) {
    const p = this.active(s);
    const nm = pretty(p.name);

    if (ailment === 'confusion') {
      if (p.confused > 0) { if (!quiet) this.say(`${nm} is already confused!`); return; }
      p.confused = 2 + Math.floor(Math.random() * 4);
      return this.say(`${nm} became confused!`, { conf: s, value: true });
    }

    let code = AILMENT_CODE[ailment];
    if (!code) { if (!quiet) this.say('But it failed!'); return; }
    if (move.name === 'toxic') code = 'tox';
    if (p.status) { if (!quiet) this.say('But it failed!'); return; }

    const t = p.types;
    const immune =
      (code === 'brn' && t.includes('fire')) ||
      (code === 'frz' && t.includes('ice')) ||
      ((code === 'psn' || code === 'tox') && (t.includes('poison') || t.includes('steel')));
    if (immune) { if (!quiet) this.say(`It doesn't affect ${nm}...`); return; }

    this.setStatus(s, code, STATUS_MSG[code](nm));
  }

  changeStage(s, key, delta) {
    const p = this.active(s);
    const nm = pretty(p.name);
    const cur = p.stages[key];
    if (delta > 0 && cur >= 6) return this.say(`${nm}'s ${STAT_NAME[key]} won't go any higher!`);
    if (delta < 0 && cur <= -6) return this.say(`${nm}'s ${STAT_NAME[key]} won't go any lower!`);
    p.stages[key] = Math.max(-6, Math.min(6, cur + delta));
    const word = delta >= 2 ? 'sharply rose!' : delta === 1 ? 'rose!' : delta <= -2 ? 'harshly fell!' : 'fell!';
    this.say(`${nm}'s ${STAT_NAME[key]} ${word}`, { stat: s, dir: delta > 0 ? 'up' : 'down' });
  }

  /* ---------- the turn ---------- */
  // action: { type: 'move', index } or { type: 'switch', index }
  turn(actions) {
    if (this.winner !== null || this.needSwitch.some(x => x)) throw new Error('Cannot take a turn now');
    this.log = [];
    this.moved = [false, false];
    this.selfKo = null;

    // a Pokémon that used Hyper Beam must recharge
        actions = actions.map((a, s) => {
      const me = this.active(s);
      if (a.type !== 'move') return a;
      if (me.recharge) return { type: 'recharge' };
      if (!hasPP(me)) return { type: 'struggle' }; // no PP left
      return a;
    });

    const prio = s => {
      const a = actions[s];
      if (a.type === 'switch') return 6;
            if (a.type === 'recharge' || a.type === 'struggle') return 0;
      return this.active(s).moves[a.index].priority || 0;
    };
    const speed = s => this.effSpeed(this.active(s));

    let order;
    if (prio(0) !== prio(1)) order = prio(0) > prio(1) ? [0, 1] : [1, 0];
    else if (speed(0) !== speed(1)) order = speed(0) > speed(1) ? [0, 1] : [1, 0];
    else order = Math.random() < 0.5 ? [0, 1] : [1, 0];

    for (const s of order) {
      const me = this.active(s);
      if (me.hp <= 0) continue; // fainted before it could move
      const a = actions[s];
      if (a.type === 'switch') this.doSwitch(s, a.index);
      else if (a.type === 'recharge') { me.recharge = false; this.say(`${pretty(me.name)} must recharge!`); }
            else if (a.type === 'struggle') this.doMove(s, -1);
      else this.doMove(s, a.index);
      this.moved[s] = true;
    }

    // end of turn: burn, poison, Leech Seed, screens wearing off
    for (const s of order) this.residual(s);
    for (const s of [0, 1]) {
      this.active(s).flinch = false;
      for (const key of ['reflect', 'lightScreen']) {
        if (this.sides[s][key] > 0 && --this.sides[s][key] === 0) {
          this.say(`${pretty(this.active(s).name)}'s ${key === 'reflect' ? 'Reflect' : 'Light Screen'} wore off!`);
        }
      }
    }

    const dead = [!this.alive(0), !this.alive(1)];
    if (dead[0] && dead[1]) this.winner = this.selfKo !== null ? 1 - this.selfKo : Math.round(Math.random());
    else if (dead[0]) this.winner = 1;
    else if (dead[1]) this.winner = 0;
    else for (const s of [0, 1]) if (this.active(s).hp <= 0) this.needSwitch[s] = true;

    if (this.winner !== null) this.say(`Player ${this.winner + 1} wins the battle!`);
    return this.log;
  }

  residual(s) {
    const p = this.active(s);
    if (p.hp <= 0) return;
    const nm = pretty(p.name);
    const eighth = Math.max(1, Math.floor(p.maxHp / 8));

    if (p.status === 'brn') this.hurt(s, eighth, `${nm} was hurt by its burn!`);
    else if (p.status === 'psn') this.hurt(s, eighth, `${nm} was hurt by poison!`);
    else if (p.status === 'tox') {
      this.hurt(s, Math.max(1, Math.floor(p.maxHp * p.toxic / 16)), `${nm} was hurt by poison!`);
      p.toxic = Math.min(15, p.toxic + 1);
    }

    if (p.hp > 0 && p.seeded) {
      this.hurt(s, eighth, `${nm}'s health was sapped by Leech Seed!`);
      const o = this.active(1 - s);
      if (o.hp > 0) this.heal(1 - s, eighth, `${pretty(o.name)} restored a little HP!`);
    }
  }

  doSwitch(s, index) {
    const old = this.active(s);
    resetVolatile(old);
    this.sides[s].active = index;
    this.say(`Player ${s + 1} withdrew ${pretty(old.name)} and sent out ${pretty(this.active(s).name)}!`, { sent: s, mon: snap(this.active(s)) });
  }

  // used after a faint
  forceSwitch(s, index) {
    if (!this.needSwitch[s]) throw new Error('No switch needed');
    if (this.sides[s].team[index].hp <= 0) throw new Error('That Pokémon has fainted');
    this.log = [];
    resetVolatile(this.active(s));
    this.sides[s].active = index;
    this.needSwitch[s] = false;
    this.say(`Player ${s + 1} sent out ${pretty(this.active(s).name)}!`, { sent: s, mon: snap(this.active(s)) });
    return this.log;
  }

  /* ---------- using a move ---------- */
  // can the Pokémon act this turn? (sleep, freeze, flinch, confusion, paralysis)
  canAct(s) {
    const p = this.active(s);
    const nm = pretty(p.name);

    if (p.status === 'slp') {
      p.sleep--;
      if (p.sleep > 0) { this.say(`${nm} is fast asleep.`); return false; }
      this.setStatus(s, null, `${nm} woke up!`);
    }
    if (p.status === 'frz') {
      if (Math.random() < 0.2) this.setStatus(s, null, `${nm} thawed out!`);
      else { this.say(`${nm} is frozen solid!`); return false; }
    }
    if (p.flinch) { this.say(`${nm} flinched and couldn't move!`); return false; }
    if (p.confused > 0) {
      p.confused--;
      if (p.confused === 0) this.say(`${nm} snapped out of its confusion!`, { conf: s, value: false });
      else {
        this.say(`${nm} is confused!`);
        if (Math.random() < 0.5) {
          const A = Math.floor(p.stats.atk * stageMult(p.stages.atk));
          const D = Math.max(1, Math.floor(p.stats.def * stageMult(p.stages.def)));
          let dmg = Math.floor(Math.floor(22 * 40 * A / D) / 50) + 2;
          dmg = Math.max(1, Math.floor(dmg * (85 + Math.floor(Math.random() * 16)) / 100));
          this.hurt(s, Math.min(dmg, p.hp), 'It hurt itself in its confusion!');
          return false;
        }
      }
    }
    if (p.status === 'par' && Math.random() < 0.25) {
      this.say(`${nm} is fully paralyzed! It can't move!`);
      return false;
    }
    return true;
  }

    doMove(s, index) {
    const atk = this.active(s);
    const def = this.active(1 - s);
    const move = index < 0 ? STRUGGLE : atk.moves[index];

    if (!this.canAct(s)) return;

    if (index >= 0) move.pp = Math.max(0, move.pp - 1); // PP is only spent if the move is attempted
    else this.say(`${pretty(atk.name)} has no moves left!`);

    this.say(`${pretty(atk.name)} used ${pretty(move.name)}!`, { use: s, mtype: move.type, atk: isDamaging(move), mname: move.name });
    this.runMove(s, atk, def, move);

    if (SELF_KO.includes(move.name) && atk.hp > 0) {
      this.selfKo = s;
      this.hurt(s, atk.hp, `${pretty(atk.name)} blew itself up!`);
    }
  }

  accurate(atk, def, move) {
    if (move.accuracy === null || move.accuracy === undefined) return true;
    if (move.category === 'ohko') return roll(move.accuracy);
    const st = Math.max(-6, Math.min(6, atk.stages.acc - def.stages.eva));
    return roll(move.accuracy * accMult(st));
  }

  runMove(s, atk, def, move) {
    if (move.name === 'dream-eater' && def.status !== 'slp') return this.say('But it failed!');
    if (!this.accurate(atk, def, move)) return this.say(`${pretty(atk.name)}'s attack missed!`);
    if (move.category === 'ohko') return this.ohko(s, def, move);
    if (isDamaging(move)) return this.attackMove(s, atk, def, move);
    return this.statusMove(s, atk, def, move);
  }

  ohko(s, def, move) {
    if (getEffectiveness(move.type, def.types) === 0) return this.say(`It doesn't affect ${pretty(def.name)}...`);
    this.say("It's a one-hit KO!");
    this.hurt(1 - s, def.hp);
  }

  attackMove(s, atk, def, move) {
    const d = 1 - s;
    let total = 0, n = 0, crit = false, eff = 1;

    if (FIXED[move.name] || move.name === 'super-fang') {
      eff = getEffectiveness(move.type, def.types);
      if (eff > 0) { total = FIXED[move.name] || Math.max(1, Math.floor(def.hp / 2)); n = 1; }
    } else {
      const hits = rollHits(move);
      const screen = isSpecial(move.type) ? this.sides[d].lightScreen > 0 : this.sides[d].reflect > 0;
      for (let i = 0; i < hits; i++) {
        const r = calcDamage(atk, def, move, { screen });
        eff = r.effectiveness;
        if (eff === 0) break;
        total += r.damage; n++;
        if (r.crit) crit = true;
        if (total >= def.hp) break;
      }
    }

    if (eff === 0) return this.say(`It doesn't affect ${pretty(def.name)}...`);

    if (move.name === 'false-swipe') total = Math.min(total, def.hp - 1);
    if (SELF_KO.includes(move.name)) total *= 2;
    total = Math.min(total, def.hp);

    if (n > 1) this.say(`Hit ${n} times!`);
    if (crit) this.say('A critical hit!');
    if (eff > 1) this.say("It's super effective!");
    if (eff < 1) this.say("It's not very effective...");
    this.hurt(d, total);

    // fire thaws a frozen target
    if (def.status === 'frz' && move.type === 'fire' && def.hp > 0 && total > 0) {
      this.setStatus(d, null, `${pretty(def.name)} thawed out!`);
    }

    // drain and recoil
    if (move.drain > 0 && total > 0) {
      this.heal(s, Math.max(1, Math.floor(total * move.drain / 100)), `${pretty(def.name)} had its energy drained!`);
    }
    if (move.drain < 0 && total > 0) {
      this.hurt(s, Math.max(1, Math.floor(total * -move.drain / 100)), `${pretty(atk.name)} was hurt by recoil!`);
      if (atk.hp <= 0) this.selfKo = s;
    }

    // side effects on the target
    if (def.hp > 0 && total > 0) {
      if (move.flinchChance && !this.moved[d] && roll(move.flinchChance)) def.flinch = true;
      if (move.ailment !== 'none' && move.ailmentChance && roll(move.ailmentChance)) this.inflict(d, move.ailment, move, true);
      if (move.category === 'damage+lower' && move.statChanges.length && roll(move.statChance || 100)) {
        for (const sc of move.statChanges) this.changeStage(d, STAT_KEY[sc.stat], sc.change);
      }
    }
    // side effects on the user
    if (atk.hp > 0 && move.category === 'damage+raise' && move.statChanges.length && roll(move.statChance || 100)) {
      for (const sc of move.statChanges) this.changeStage(s, STAT_KEY[sc.stat], sc.change);
    }

    if (move.name === 'hyper-beam' && def.hp > 0) atk.recharge = true;
  }

  statusMove(s, atk, def, move) {
    const d = 1 - s;
    const n = move.name;
    const nm = pretty(atk.name);
    const dn = pretty(def.name);

    if (n === 'splash') return this.say('But nothing happened!');

    if (n === 'haze') {
      atk.stages = freshStages(); def.stages = freshStages();
      return this.say('All stat changes were eliminated!');
    }

    if (n === 'reflect' || n === 'light-screen') {
      const key = n === 'reflect' ? 'reflect' : 'lightScreen';
      if (this.sides[s][key] > 0) return this.say('But it failed!');
      this.sides[s][key] = 5;
      return this.say(`${nm} put up ${n === 'reflect' ? 'Reflect' : 'Light Screen'}!`);
    }

    if (n === 'rest') {
      if (atk.hp >= atk.maxHp || atk.status === 'slp') return this.say('But it failed!');
      atk.hp = atk.maxHp; atk.status = 'slp'; atk.sleep = 3; atk.toxic = 0;
      return this.say(`${nm} slept and became healthy!`, { heal: s, hp: atk.hp, status: s, value: 'slp' });
    }

    if (n === 'leech-seed') {
      if (def.types.includes('grass')) return this.say(`It doesn't affect ${dn}...`);
      if (def.seeded) return this.say('But it failed!');
      def.seeded = true;
      return this.say(`${dn} was seeded!`);
    }

    if (move.category === 'heal' && move.healing > 0) {
      if (atk.hp >= atk.maxHp) return this.say(`${nm}'s HP is full!`);
      return this.heal(s, Math.max(1, Math.floor(atk.maxHp * move.healing / 100)), `${nm} regained health!`);
    }

    if (move.category === 'swagger') {
      for (const sc of move.statChanges) this.changeStage(d, STAT_KEY[sc.stat], sc.change);
      return this.inflict(d, 'confusion', move, false);
    }

    if (move.category === 'ailment') {
      if (n === 'thunder-wave' && getEffectiveness('electric', def.types) === 0) {
        return this.say(`It doesn't affect ${dn}...`);
      }
      return this.inflict(d, move.ailment, move, false);
    }

    if (move.statChanges.length) {
      const target = move.target.startsWith('user') ? s : d;
      for (const sc of move.statChanges) this.changeStage(target, STAT_KEY[sc.stat], sc.change);
      return;
    }

    this.say('But nothing happened!');
  }
}

module.exports = { Battle, makePokemon, learnableMoves, defaultMoves, moveCard };