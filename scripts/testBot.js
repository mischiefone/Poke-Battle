const { Battle, makePokemon } = require('../server/battle');
const { botAction, botPickSwitch, makeBotTeam } = require('../server/bot');

const wins = [0, 0];
for (let n = 0; n < 200; n++) {
  const b = new Battle(makeBotTeam(3, 'normal').map(id => makePokemon(id)), makeBotTeam(3, 'normal').map(id => makePokemon(id)));
  const level = ['hard', 'easy'];
  let t = 0;
  while (b.winner === null && t++ < 300) {
    b.turn([botAction(b, 0, level[0]), botAction(b, 1, level[1])]);
    for (const s of [0, 1]) if (b.needSwitch[s] && b.winner === null) b.forceSwitch(s, botPickSwitch(b, s, level[s]));
  }
  if (b.winner !== null) wins[b.winner]++;
}
console.log('Hard bot wins:', wins[0], '| Easy bot wins:', wins[1]);