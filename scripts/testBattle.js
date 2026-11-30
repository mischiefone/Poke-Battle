const { Battle, makePokemon } = require('../server/battle');

// team 1: Pikachu, Charizard, Blastoise | team 2: Gyarados, Onix, Alakazam
const b = new Battle(
  [makePokemon(25), makePokemon(6), makePokemon(9)],
  [makePokemon(130), makePokemon(95), makePokemon(65)]
);

console.log('Player 1 moves:', b.active(0).moves.map(m => m.name).join(', '));
console.log('Player 2 moves:', b.active(1).moves.map(m => m.name).join(', '));

let turn = 1;
while (!b.winner && turn < 100) {
  console.log(`\n--- Turn ${turn++} ---`);
  const pick = s => ({ type: 'move', index: Math.floor(Math.random() * b.active(s).moves.length) });
  b.turn([pick(0), pick(1)]).forEach(l => console.log(l));

  // auto-replace fainted Pokémon with the first one still alive
  for (const s of [0, 1]) {
    if (b.needSwitch[s]) {
      const i = b.sides[s].team.findIndex(p => p.hp > 0);
      b.forceSwitch(s, i).forEach(l => console.log(l));
    }
  }
}