const fs = require('fs');
const BASE = 'https://pokeapi.co/api/v2';

async function get(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error('Failed: ' + url);
  return r.json();
}

(async () => {
  const pokemon = require('../data/pokemon.json');
  const names = new Set();
  Object.values(pokemon).forEach(p => p.learnset.forEach(l => names.add(l.move)));

  const moves = {};
  for (const name of names) {
    const m = await get(`${BASE}/move/${name}`);
    const meta = m.meta || {};
    moves[name] = {
      name, type: m.type.name, power: m.power, accuracy: m.accuracy,
      pp: m.pp, priority: m.priority,
      target: m.target.name,
      category: meta.category ? meta.category.name : 'damage',
      ailment: meta.ailment ? meta.ailment.name : 'none',
      ailmentChance: meta.ailment_chance || 0,
      flinchChance: meta.flinch_chance || 0,
      statChance: meta.stat_chance || 0,
      statChanges: m.stat_changes.map(s => ({ stat: s.stat.name, change: s.change })),
      drain: meta.drain || 0,
      healing: meta.healing || 0,
      minHits: meta.min_hits || 1,
      maxHits: meta.max_hits || 1,
      critRate: meta.crit_rate || 0
    };
    console.log('move', name);
  }
  fs.writeFileSync('data/moves.json', JSON.stringify(moves, null, 2));
  console.log('Done!');
})();