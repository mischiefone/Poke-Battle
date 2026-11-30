const pokemon = require('../data/pokemon.json');
const moves = require('../data/moves.json');
const { calcStats, calcDamage } = require('../server/damage');

function make(id) {
  const p = pokemon[id];
  return { name: p.name, types: p.types, stats: calcStats(p.stats) };
}

const pikachu = make(25);
const gyarados = make(130);
const onix = make(95);

console.log('Gyarados HP:', gyarados.stats.hp, '| Onix HP:', onix.stats.hp);

for (const [target, name] of [[gyarados, 'Gyarados'], [onix, 'Onix']]) {
  const r = calcDamage(pikachu, target, moves['thunderbolt']);
  console.log(`Thunderbolt vs ${name}: ${r.damage} damage, ${r.effectiveness}x`);
}