const { calcStats, calcDamage } = require('./damage');
const pokemonData = require('../data/pokemon.json');
const movesData = require('../data/moves.json');

const pretty = s => s.replace(/-/g, ' ');
const snap = p => ({ id: p.id, name: p.name, hp: p.hp, maxHp: p.maxHp });

// build a level 50 Pokémon with its 4 best moves
function makePokemon(id) {
  const p = pokemonData[id];
  const stats = calcStats(p.stats);

  const known = p.learnset
    .filter(l => l.level <= 50 && movesData[l.move])
    .sort((a, b) => b.level - a.level);

  const seen = new Set();
  const chosen = [];
  // prefer damaging moves, newest first
  for (const l of known) {
    const m = movesData[l.move];
    if (m.power && !seen.has(l.move) && chosen.length < 4) {
      seen.add(l.move);
      chosen.push({ ...m, pp: m.pp });
    }
  }
  // fill leftover slots with anything
  for (const l of known) {
    if (!seen.has(l.move) && chosen.length < 4) {
      seen.add(l.move);
      chosen.push({ ...movesData[l.move], pp: movesData[l.move].pp });
    }
  }

  return { id: p.id, name: p.name, types: p.types, stats, maxHp: stats.hp, hp: stats.hp, moves: chosen };
}

class Battle {
  constructor(team1, team2) {
    this.sides = [{ team: team1, active: 0 }, { team: team2, active: 0 }];
    this.log = [];
    this.winner = null;
    this.needSwitch = [false, false];
  }

  active(s) { return this.sides[s].team[this.sides[s].active]; }
  say(msg, extra = {}) { this.log.push({ text: msg, ...extra }); }
  alive(s) { return this.sides[s].team.some(p => p.hp > 0); }

  // action: { type: 'move', index: 0-3 } or { type: 'switch', index: teamIndex }
  turn(actions) {
    this.log = [];
    if (this.winner || this.needSwitch.some(x => x)) throw new Error('Cannot take a turn now');

    const prio = s => actions[s].type === 'switch' ? 6 : (this.active(s).moves[actions[s].index].priority || 0);
    const speed = s => this.active(s).stats.spe;

    let order = [0, 1];
    if (prio(0) !== prio(1)) order = prio(0) > prio(1) ? [0, 1] : [1, 0];
    else if (speed(0) !== speed(1)) order = speed(0) > speed(1) ? [0, 1] : [1, 0];
    else order = Math.random() < 0.5 ? [0, 1] : [1, 0];

    for (const s of order) {
      if (this.winner) break;
      if (this.active(s).hp <= 0) continue; // fainted before it could move
      if (actions[s].type === 'switch') this.doSwitch(s, actions[s].index);
      else this.doMove(s, actions[s].index);
    }

    for (const s of [0, 1]) {
      if (!this.alive(s)) this.winner = 1 - s;
      else if (this.active(s).hp <= 0) this.needSwitch[s] = true;
    }
    if (this.winner !== null) this.say(`Player ${this.winner + 1} wins the battle!`);
    return this.log;
  }

  doSwitch(s, index) {
    const old = this.active(s);
    this.sides[s].active = index;
   this.say(`Player ${s + 1} withdrew ${pretty(old.name)} and sent out ${pretty(this.active(s).name)}!`, { sent: s, mon: snap(this.active(s)) });
  }

  // used after a faint
  forceSwitch(s, index) {
    if (!this.needSwitch[s]) throw new Error('No switch needed');
    if (this.sides[s].team[index].hp <= 0) throw new Error('That Pokémon has fainted');
    this.log = [];
    this.sides[s].active = index;
    this.needSwitch[s] = false;
    this.say(`Player ${s + 1} sent out ${pretty(this.active(s).name)}!`, { sent: s, mon: snap(this.active(s)) });
    return this.log;
  }

  doMove(s, index) {
    const atk = this.active(s);
    const def = this.active(1 - s);
    const move = atk.moves[index];

    this.say(`${pretty(atk.name)} used ${pretty(move.name)}!`, { use: s });

    if (move.accuracy !== null && Math.random() * 100 >= move.accuracy) {
      this.say(`${pretty(atk.name)}'s attack missed!`);
      return;
    }
    if (!move.power) {
      this.say('But nothing happened. (status moves coming later)');
      return;
    }

    const r = calcDamage(atk, def, move);
    if (r.effectiveness === 0) {
      this.say(`It doesn't affect ${pretty(def.name)}...`);
      return;
    }
    def.hp = Math.max(0, def.hp - r.damage);
    if (r.crit) this.say('A critical hit!');
    if (r.effectiveness > 1) this.say("It's super effective!");
    if (r.effectiveness < 1) this.say("It's not very effective...");
    this.say(`${pretty(def.name)} has ${def.hp}/${def.maxHp} HP left.`, { hit: 1 - s, hp: def.hp });
    if (def.hp <= 0) this.say(`${pretty(def.name)} fainted!`, { faint: 1 - s });
  }
}

module.exports = { Battle, makePokemon };