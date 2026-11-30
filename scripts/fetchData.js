const fs = require('fs');
const BASE = 'https://pokeapi.co/api/v2';

async function get(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error('Failed: ' + url);
  return r.json();
}

(async () => {
  const pokemon = {};
  const moveNames = new Set();

  for (let id = 1; id <= 151; id++) {
    const p = await get(`${BASE}/pokemon/${id}`);
    const stat = n => p.stats.find(s => s.stat.name === n).base_stat;

    // use old types (e.g. Clefairy was Normal before Fairy existed)
    const past = p.past_types.find(x => x.generation.name === 'generation-v');
    const types = (past ? past.types : p.types).map(t => t.type.name);

    const learnset = [];
    for (const m of p.moves) {
      const d = m.version_group_details.find(
        v => v.version_group.name === 'firered-leafgreen' &&
             v.move_learn_method.name === 'level-up'
      );
      if (d) {
        learnset.push({ move: m.move.name, level: d.level_learned_at });
        moveNames.add(m.move.name);
      }
    }

    pokemon[id] = {
      id, name: p.name, types,
      stats: {
        hp: stat('hp'), atk: stat('attack'), def: stat('defense'),
        spa: stat('special-attack'), spd: stat('special-defense'), spe: stat('speed')
      },
      learnset
    };
    console.log(id, p.name);
  }

  const moves = {};
  for (const name of moveNames) {
    const m = await get(`${BASE}/move/${name}`);
    moves[name] = {
      name, type: m.type.name, power: m.power, accuracy: m.accuracy,
      pp: m.pp, priority: m.priority
    };
    console.log('move', name);
  }

  fs.writeFileSync('data/pokemon.json', JSON.stringify(pokemon, null, 2));
  fs.writeFileSync('data/moves.json', JSON.stringify(moves, null, 2));
  console.log('Done!');
})();