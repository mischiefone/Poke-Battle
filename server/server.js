const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const { botAction, botPickSwitch, makeBotTeam } = require('./bot');
const { Battle, makePokemon, learnableMoves, defaultMoves, moveCard } = require('./battle');

const app = express();
const httpServer = http.createServer(app);
const io = new Server(httpServer);
app.use(express.static('public'));
const pokemonData = require('../data/pokemon.json');
app.get('/api/pokemon', (req, res) =>
  res.json(Object.values(pokemonData).map(p => ({ id: p.id, name: p.name, types: p.types }))));
app.get('/api/moves/:id', (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id < 1 || id > 151) return res.status(404).json({ error: 'Unknown Pokémon' });
  res.json({ moves: learnableMoves(id).map(moveCard), defaults: defaultMoves(id) });
});
const rooms = {};
const GRACE = 60 * 1000;          // how long an online room waits for a player to return
const SOLO_GRACE = 5 * 60 * 1000; // and for a solo battle

const tokenOf = socket => String((socket.handshake.auth && socket.handshake.auth.token) || '').slice(0, 64) || null;
const roomExtras = socket => ({ tokens: [tokenOf(socket), null], away: [false, false], timers: [null, null], rematch: [false, false] });

// delete a room; tell everyone in it except "except"
function dropRoom(code, except) {
  const room = rooms[code];
  if (!room) return;
  room.timers.forEach(t => clearTimeout(t));
  (except ? except.to(code) : io.to(code)).emit('opponentLeft');
  delete rooms[code];
}
function makeCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let c;
  do {
    c = Array.from({ length: 6 }, () => chars[Math.floor(Math.random() * chars.length)]).join('');
  } while (rooms[c]);
  return c;
}

// team = [{ id, moves: [names] }]; a missing/empty move list means "auto-pick"
function validTeam(t) {
  return Array.isArray(t) && t.length >= 1 && t.length <= 6 && t.every(e => {
    if (!e || !Number.isInteger(e.id) || e.id < 1 || e.id > 151) return false;
    if (e.moves === undefined || e.moves === null) return true;
    if (!Array.isArray(e.moves) || e.moves.length > 4) return false;
    const ok = learnableMoves(e.id);
    return new Set(e.moves).size === e.moves.length && e.moves.every(n => ok.includes(n));
  });
}
// what each player is allowed to see (opponent's bench stays hidden)
function view(room, s) {
  const b = room.battle;
  const o = b.active(1 - s);
  return {
    you: b.sides[s].team.map(p => ({
            id: p.id, name: p.name, hp: p.hp, maxHp: p.maxHp, types: p.types, status: p.status, conf: p.confused > 0,
            moves: p.moves.map(m => ({ name: m.name, type: m.type, power: m.power, pp: m.pp, maxPp: m.maxPp }))
    })),
    active: b.sides[s].active,
    opp: {
      id: o.id, name: o.name, hp: o.hp, maxHp: o.maxHp, status: o.status, conf: o.confused > 0,
      remaining: b.sides[1 - s].team.filter(p => p.hp > 0).length
    },
    oppNeedSwitch: b.needSwitch[1 - s],
    needSwitch: b.needSwitch[s],
    winner: b.winner === null ? null : (b.winner === s ? 'you' : 'opponent')
  };
}

const who = (side, s) => (side === s ? 'you' : 'opp');

function personalize(e, s) {
  const text = e.text
    .replace(`Player ${s + 1} wins the battle!`, 'You won the battle!')
    .replace(`Player ${2 - s} wins the battle!`, 'You lost the battle!')
    .replace(`Player ${s + 1}`, 'You')
    .replace(`Player ${2 - s}`, 'The opponent');
  const out = { text };
  if (e.use !== undefined) { out.use = who(e.use, s); out.mtype = e.mtype; out.atk = e.atk; out.mname = e.mname; }
  if (e.hit !== undefined) { out.hit = who(e.hit, s); out.hp = e.hp; }
  if (e.heal !== undefined) { out.heal = who(e.heal, s); out.hp = e.hp; }
  if (e.faint !== undefined) out.faint = who(e.faint, s);
  if (e.sent !== undefined) { out.sent = who(e.sent, s); out.mon = e.mon; }
  if (e.status !== undefined) { out.status = who(e.status, s); out.value = e.value; }
  if (e.conf !== undefined) { out.conf = who(e.conf, s); out.value = e.value; }
  if (e.stat !== undefined) { out.stat = who(e.stat, s); out.dir = e.dir; }
  return out;
}

function broadcast(room, log) {
  [0, 1].forEach(s => {
    if (!room.players[s]) return; // the bot has no screen
    io.to(room.players[s]).emit('update', {
      log: log.map(e => personalize(e, s)),
      state: view(room, s)
    });
  });
}

// in a bot battle, the bot replaces its own fainted Pokémon right away
function withBotSwitch(room, log) {
  const b = room.battle;
  if (room.bot && b.winner === null && b.needSwitch[1]) {
    return log.concat(b.forceSwitch(1, botPickSwitch(b, 1, room.bot.level)));
  }
  return log;
}

function validAction(b, s, a) {
  if (!a) return false;
  if (a.type === 'move') {
    const me = b.active(s);
    if (!me.moves.some(m => m.pp > 0)) return true; // Struggle
    const m = me.moves[a.index];
    return Number.isInteger(a.index) && !!m && m.pp > 0;
  }
  if (a.type === 'switch') {
    const p = b.sides[s].team[a.index];
    return !!p && p.hp > 0 && a.index !== b.sides[s].active;
  }
  return false;
}

io.on('connection', socket => {
    socket.on('soloStart', (team, level, cb) => {
    if (typeof cb !== 'function') return;
    if (!validTeam(team)) return cb({ error: 'Pick 1 to 6 Pokémon first' });
    if (!['easy', 'normal', 'hard'].includes(level)) level = 'normal';

    // leave an old room if this player had one
    const old = socket.data && socket.data.code;
    if (old && rooms[old]) { socket.leave(old); dropRoom(old, socket); }

    const code = makeCode();
    const botIds = makeBotTeam(team.length, level);
    const room = {
      players: [socket.id, null], bot: { level },
      teams: [team, botIds.map(id => ({ id }))], pending: [null, null],
      battle: new Battle(team.map(e => makePokemon(e.id, e.moves)), botIds.map(id => makePokemon(id)))
    };
    rooms[code] = room;
    socket.data = { code, side: 0 };
    socket.join(code);
    cb({ ok: true, code });
    broadcast(room, [{ text: 'A trainer bot challenges you to a battle!' }]);
  });

  socket.on('createRoom', (team, cb) => {
    if (!validTeam(team)) return cb({ error: 'Pick 1 to 6 Pokémon (ids 1-151)' });
    const code = makeCode();
    rooms[code] = { players: [socket.id], teams: [team], pending: [null, null], battle: null, ...roomExtras(socket) };
    socket.data = { code, side: 0 };
    socket.join(code);
    cb({ code });
  });

  socket.on('joinRoom', (code, team, cb) => {
    code = String(code || '').toUpperCase();
    const room = rooms[code];
    if (!room) return cb({ error: 'Room not found' });
    if (room.players.length >= 2) return cb({ error: 'Room is full' });
    if (!validTeam(team)) return cb({ error: 'Pick 1 to 6 Pokémon (ids 1-151)' });

    room.players.push(socket.id);
    room.tokens[1] = tokenOf(socket) !== room.tokens[0] ? tokenOf(socket) : null;
    room.teams.push(team);
    socket.data = { code, side: 1 };
    socket.join(code);
    cb({ ok: true, code });

        room.battle = new Battle(room.teams[0].map(e => makePokemon(e.id, e.moves)), room.teams[1].map(e => makePokemon(e.id, e.moves)));
    broadcast(room, [{ text: 'Battle started!' }]);
  });

    socket.on('action', a => {
    const { code, side: s } = socket.data || {};
    const room = rooms[code];
    if (!room || !room.battle) return;
    const b = room.battle;
    if (b.winner !== null) return;
    
    // someone fainted: only that player can act, and only by switching
    if (b.needSwitch.some(x => x)) {
      if (!b.needSwitch[s] || !validAction(b, s, a) || a.type !== 'switch') return;
      return broadcast(room, b.forceSwitch(s, a.index));
    }

    if (!validAction(b, s, a)) return socket.emit('errorMsg', 'Invalid action');
    room.pending[s] = a;

    if (room.bot) {
      try { room.pending[1] = botAction(b, 1, room.bot.level); }
      catch (err) {
        console.error(err);
        room.pending[1] = { type: 'move', index: Math.max(0, b.active(1).moves.findIndex(m => m.pp > 0)) };
      }
    }

    if (room.pending[0] && room.pending[1]) {
      try {
        const log = b.turn(room.pending);
        room.pending = [null, null];
        broadcast(room, withBotSwitch(room, log));
      } catch (err) {
        console.error(err);
        room.pending = [null, null];
        io.to(code).emit('errorMsg', 'Something went wrong with that turn. Please choose again.');
      }
    } else {
      socket.emit('waiting');
    }
  });
  
    // a player came back (page refresh, phone unlocked, Wi-Fi back)
  socket.on('rejoin', (code, cb) => {
    if (typeof cb !== 'function') return;
    code = String(code || '').toUpperCase();
    const room = rooms[code], tok = tokenOf(socket);
    const s = room && tok ? room.tokens.indexOf(tok) : -1;
    if (s < 0) return cb({ error: 'gone' });

    const oldId = room.players[s];
    if (oldId && oldId !== socket.id) { // kick the stale connection
      const o = io.sockets.sockets.get(oldId);
      if (o) { o.data = {}; o.leave(code); o.disconnect(true); }
    }
    clearTimeout(room.timers[s]);
    room.away[s] = false;
    room.players[s] = socket.id;
    socket.data = { code, side: s };
    socket.join(code);

    const other = room.players[1 - s];
    if (other && !room.bot) io.to(other).emit('opponentBack');
    cb({ ok: true, started: !!room.battle });
    if (room.battle) {
      socket.emit('restore', {
        state: view(room, s), waiting: !!room.pending[s],
        rematchSent: room.rematch[s], rematchAsked: room.rematch[1 - s]
      });
    }
  });

  socket.on('rematch', () => {
    const { code, side: s } = socket.data || {};
    const room = rooms[code];
    if (!room || !room.battle || room.battle.winner === null) return;
    room.rematch[s] = true;
    if (room.bot) room.rematch[1] = true;
    const o = 1 - s;
    if (!room.rematch[o]) {
      if (room.players[o]) io.to(room.players[o]).emit('rematchAsked');
      return socket.emit('rematchWait');
    }
    room.rematch = [false, false];
    room.pending = [null, null];
    room.battle = new Battle(
      room.teams[0].map(e => makePokemon(e.id, e.moves)),
      room.teams[1].map(e => makePokemon(e.id, e.moves))
    );
    io.to(code).emit('newGame');
    broadcast(room, [{ text: 'Rematch! The battle begins!' }]);
  });

  socket.on('leaveRoom', () => {
    const { code } = socket.data || {};
    socket.data = {};
    if (code) { socket.leave(code); dropRoom(code, socket); }
  });

   socket.on('disconnect', () => {
    const { code, side: s } = socket.data || {};
    const room = rooms[code];
    if (!room || room.players[s] !== socket.id) return; // an old connection that was already replaced

    room.away[s] = true;
    const other = room.players[1 - s];
    if (!room.bot && other && !room.away[1 - s]) io.to(other).emit('opponentAway', GRACE / 1000);
    clearTimeout(room.timers[s]);
    room.timers[s] = setTimeout(() => dropRoom(code), room.bot ? SOLO_GRACE : GRACE);
  });
});

const PORT = process.env.PORT || 3000;
httpServer.listen(PORT, () => console.log('Server running on port ' + PORT));
process.on('uncaughtException', e => console.error('Uncaught:', e));