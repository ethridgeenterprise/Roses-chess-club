import {spawn} from 'node:child_process';
import {resolve} from 'node:path';
import {Chess} from './public/chess-game.js';

const ENGINE = resolve(
  'node_modules/stockfish/bin/stockfish-19-lite-single.js'
);

export const COMPUTER_LEVELS = Object.freeze({
  1: {name:'Beginner', rating:800, skill:0, time:200},
  2: {name:'Casual', rating:1200, skill:5, time:350},
  3: {name:'Intermediate', rating:1600, time:1500},
  4: {name:'Advanced', rating:2000, time:2500},
  5: {name:'Expert', rating:2400, time:3500}
});

let activeEngines = 0;
const MAX_ENGINES = 2;

export function computerMove(fen, level, {variant='standard'}={}) {
  const config = COMPUTER_LEVELS[level];

  if (!config)
    return Promise.reject(new Error('Invalid difficulty.'));

  const game = new Chess(fen, {variant});

  if (!game.moves().length)
    return Promise.reject(new Error('Game has ended.'));

  if (activeEngines >= MAX_ENGINES)
    return Promise.reject(new Error('Computer busy. Please retry.'));

  return new Promise((resolveMove, reject) => {
    const engine = spawn(
      process.execPath,
      [ENGINE],
      {stdio:['pipe','pipe','pipe']}
    );

    activeEngines++;

    let finished = false;
    let buffer = '';
    let phase = 'uci';

    const timeout = setTimeout(() => {
      finish(new Error('Computer move timed out.'));
    }, 20000);

    function finish(error, move) {
      if (finished) return;

      finished = true;
      clearTimeout(timeout);

      engine.kill();

      if (error) reject(error);
      else resolveMove(move);
    }

    function send(command) {
      if (!finished && engine.stdin.writable)
        engine.stdin.write(command + '\n');
    }

    engine.once('close', () => {
      activeEngines--;
      if (!finished)
        finish(new Error('Computer engine stopped.'));
    });

    engine.on('error', error => finish(error));
    engine.stdin.on('error', error => finish(error));
    engine.stderr.resume();

    engine.stdout.setEncoding('utf8');

    engine.stdout.on('data', chunk => {
      buffer += chunk;
      const lines = buffer.split(/\r?\n/);
      buffer = lines.pop();

      for (const raw of lines) {
        if (finished) break;
        const line = raw.trim();

        if (line === 'uciok' && phase === 'uci') {
          phase = 'ready';

          send('setoption name Hash value 16');
          send('setoption name Threads value 1');
          send(`setoption name UCI_Chess960 value ${variant==='chess960'}`);

          if (level <= 2) {
            send('setoption name UCI_LimitStrength value false');
            send(`setoption name Skill Level value ${config.skill}`);
          } else {
            send('setoption name UCI_LimitStrength value true');
            send(`setoption name UCI_Elo value ${config.rating}`);
          }

          send('isready');
        }

        if (line === 'readyok' && phase === 'ready') {
          phase = 'search';

          send(`position fen ${game.fen()}`);
          send(`go movetime ${config.time}`);
        }

        if (line.startsWith('bestmove') && phase === 'search') {
          const match = line.match(
            /^bestmove ([a-h][1-8])([a-h][1-8])([qrbn])?/
          );

          if (!match) {
            finish(new Error('No legal computer move.'));
            return;
          }

          const move = {
            from: match[1],
            to: match[2],
            promotion: match[3] || 'q'
          };

          try {
            game.move(move);
            finish(null, move);
          } catch {
            finish(new Error('Illegal computer move.'));
          }
        }
      }
    });

    send('uci');
  });
}
