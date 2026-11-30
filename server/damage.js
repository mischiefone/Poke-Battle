const { getEffectiveness } = require('./typeChart');

const LEVEL = 50;
// In Gen 3, physical/special depends on the move's TYPE
const SPECIAL_TYPES = ['fire', 'water', 'grass', 'electric', 'ice', 'psychic', 'dragon', 'dark'];

// real stats at level 50 (IV 31, EV 0)
function calcStats(base) {
  const calc = b => Math.floor((2 * b + 31) * LEVEL / 100) + 5;
  return {
    hp: Math.floor((2 * base.hp + 31) * LEVEL / 100) + LEVEL + 10,
    atk: calc(base.atk), def: calc(base.def),
    spa: calc(base.spa), spd: calc(base.spd), spe: calc(base.spe),
  };
}

// attacker/defender look like: { types: [...], stats: {...} }
function calcDamage(attacker, defender, move) {
  if (!move.power) return { damage: 0, effectiveness: 1, crit: false };

  const special = SPECIAL_TYPES.includes(move.type);
  const A = special ? attacker.stats.spa : attacker.stats.atk;
  const D = special ? defender.stats.spd : defender.stats.def;

  let dmg = Math.floor(Math.floor(Math.floor(2 * LEVEL / 5 + 2) * move.power * A / D) / 50) + 2;

  const crit = Math.random() < 1 / 16;
  if (crit) dmg *= 2;

  if (attacker.types.includes(move.type)) dmg = Math.floor(dmg * 1.5); // STAB

  const effectiveness = getEffectiveness(move.type, defender.types);
  dmg = Math.floor(dmg * effectiveness);

  if (effectiveness > 0) {
    dmg = Math.floor(dmg * (85 + Math.floor(Math.random() * 16)) / 100); // 85-100% random
    dmg = Math.max(1, dmg);
  }
  return { damage: dmg, effectiveness, crit };
}

module.exports = { calcStats, calcDamage };