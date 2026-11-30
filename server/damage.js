const { getEffectiveness } = require('./typeChart');

const LEVEL = 50;
// In Gen 3, physical/special depends on the move's TYPE
const SPECIAL_TYPES = ['fire', 'water', 'grass', 'electric', 'ice', 'psychic', 'dragon', 'dark'];
const isSpecial = type => SPECIAL_TYPES.includes(type);

// real stats at level 50 (IV 31, EV 0)
function calcStats(base) {
  const calc = b => Math.floor((2 * b + 31) * LEVEL / 100) + 5;
  return {
    hp: Math.floor((2 * base.hp + 31) * LEVEL / 100) + LEVEL + 10,
    atk: calc(base.atk), def: calc(base.def),
    spa: calc(base.spa), spd: calc(base.spd), spe: calc(base.spe),
  };
}

// stat stages: -6..+6
const stageMult = n => (n >= 0 ? (2 + n) / 2 : 2 / (2 - n));
const accMult = n => (n >= 0 ? (3 + n) / 3 : 3 / (3 - n));
const CRIT_CHANCE = [1 / 16, 1 / 8, 1 / 4, 1 / 3, 1 / 2];
const stageOf = (p, k) => (p.stages ? p.stages[k] : 0);

function calcDamage(attacker, defender, move, opts = {}) {
  if (!move.power) return { damage: 0, effectiveness: 1, crit: false };

  const special = isSpecial(move.type);
  const aKey = special ? 'spa' : 'atk';
  const dKey = special ? 'spd' : 'def';

  const crit = Math.random() < CRIT_CHANCE[Math.min(4, move.critRate || 0)];

  // a critical hit ignores the attacker's drops and the defender's boosts
  let aSt = stageOf(attacker, aKey);
  let dSt = stageOf(defender, dKey);
  if (crit) { aSt = Math.max(0, aSt); dSt = Math.min(0, dSt); }

  let A = Math.floor(attacker.stats[aKey] * stageMult(aSt));
  const D = Math.max(1, Math.floor(defender.stats[dKey] * stageMult(dSt)));
  if (attacker.status === 'brn' && !special) A = Math.floor(A / 2); // burn halves physical attacks

  let dmg = Math.floor(Math.floor(Math.floor(2 * LEVEL / 5 + 2) * move.power * A / D) / 50) + 2;

  if (crit) dmg *= 2;
  if (opts.screen && !crit) dmg = Math.floor(dmg / 2); // Reflect / Light Screen

  if (attacker.types.includes(move.type)) dmg = Math.floor(dmg * 1.5); // STAB

  const effectiveness = getEffectiveness(move.type, defender.types);
  dmg = Math.floor(dmg * effectiveness);

  if (effectiveness > 0) {
    dmg = Math.floor(dmg * (85 + Math.floor(Math.random() * 16)) / 100);
    dmg = Math.max(1, dmg);
  }
  return { damage: dmg, effectiveness, crit };
}

module.exports = { calcStats, calcDamage, stageMult, accMult, isSpecial };