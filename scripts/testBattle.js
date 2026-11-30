const { Battle, makePokemon } = require('../server/battle');

const b = new Battle([25, 6, 9].map(makePokemon), [130, 65, 94].map(makePokemon));
[0, 1].forEach(s => b.sides[s].team.forEach(p =>
  console.log(`P${s + 1} ${p.name}: ${p.moves.map(m => m.name).join(', ')}`)));

let turn = 1;
while (b.winner === null && turn < 200) {
  console.log(`\n--- Turn ${turn++} ---`);
  const pick = s => ({ type: 'move', index: Math.floor(Math.random() * b.active(s).moves.length) });
  b.turn([pick(0), pick(1)]).forEach(l => console.log(l.text));
  for (const s of [0, 1]) {
    if (b.needSwitch[s]) {
      const i = b.sides[s].team.findIndex(p => p.hp > 0);
      b.forceSwitch(s, i).forEach(l => console.log(l.text));
    }
  }
}