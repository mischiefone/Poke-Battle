const { Battle, makePokemon, learnableMoves } = require('../server/battle');

console.log('Pikachu can use:', learnableMoves(25).join(', '));

const p1 = makePokemon(25, ['thunder-wave', 'quick-attack', 'surf']); // surf is not in its list, so it gets dropped
console.log('Pikachu moves:', p1.moves.map(m => `${m.name} (${m.pp} PP)`).join(', '));

const solo = makePokemon(25, ['quick-attack']);
solo.moves[0].pp = 1; // pretend it only has 1 PP left
const b = new Battle([solo], [makePokemon(143)]); // Snorlax
for (let i = 1; i <= 3 && b.winner === null; i++) {
  console.log(`\n--- Turn ${i} | Quick Attack PP: ${solo.moves[0].pp} ---`);
  b.turn([{ type: 'move', index: 0 }, { type: 'move', index: 0 }]).forEach(l => console.log(l.text));
}