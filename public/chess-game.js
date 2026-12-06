import {Chess as StandardChess, DEFAULT_POSITION} from './vendor/chess-rules/chess.js';
import {Chess as RandomChess} from './vendor/chess960/index.js';

// Use the same rules and PGN handling on the server, in workers and in replays.
// Ordinary games retain the club's existing chess.js implementation.
export class Chess {
  constructor(fen = DEFAULT_POSITION, {variant = 'standard'} = {}) {
    this.load(fen, {variant});
  }

  load(fen, {variant = this.variant || 'standard'} = {}) {
    this.variant = variant === 'chess960' ? 'chess960' : 'standard';
    const Rules = this.variant === 'chess960' ? RandomChess : StandardChess;
    this.rules = new Rules(fen);
    this.initialFen = this.rules.fen();
    if (this.variant === 'chess960') this.rules.setHeader('Variant', 'Chess960');
  }

  loadPgn(pgn, options) {
    const variant = /\[Variant\s+"(?:Chess960|Fischerandom|Fischer Random)"\]/i.test(pgn)
      ? 'chess960' : 'standard';
    this.load(DEFAULT_POSITION, {variant});
    this.rules.loadPgn(pgn, options);
    this.initialFen = this.rules.getHeaders().FEN || DEFAULT_POSITION;
  }

  reset() {
    this.load(this.initialFen, {variant:this.variant});
  }
}

for (const method of [
  'fen','turn','board','get','move','moves','undo','history','pgn',
  'header','setHeader','getHeaders','isCheck','isCheckmate','isStalemate',
  'isInsufficientMaterial','isThreefoldRepetition','isDrawByFiftyMoves',
  'isDraw','isGameOver','perft'
]) {
  Chess.prototype[method] = function(...args) { return this.rules[method](...args); };
}

// Scharnagl numbering: 518 is the familiar standard starting arrangement.
export function chess960Fen(index) {
  if (!Number.isInteger(index) || index < 0 || index > 959)
    throw new Error('Invalid Chess960 position.');
  const row = Array(8).fill(null);
  let n = index;
  row[(n % 4) * 2 + 1] = 'B'; n = Math.floor(n / 4);
  row[(n % 4) * 2] = 'B'; n = Math.floor(n / 4);
  const empty = () => row.map((p,i) => p ? -1 : i).filter(i => i >= 0);
  row[empty()[n % 6]] = 'Q'; n = Math.floor(n / 6);
  const pairs = [[0,1],[0,2],[0,3],[0,4],[1,2],[1,3],[1,4],[2,3],[2,4],[3,4]];
  const slots = empty();
  for (const i of pairs[n]) row[slots[i]] = 'N';
  empty().forEach((file,i) => { row[file] = 'RKR'[i]; });
  const rank = row.join('');
  return `${rank.toLowerCase()}/pppppppp/8/8/8/8/PPPPPPPP/${rank} w KQkq - 0 1`;
}

export function createGame(variant = 'standard', index = Math.floor(Math.random() * 960)) {
  return variant === 'chess960'
    ? new Chess(chess960Fen(index), {variant}) : new Chess();
}

// Chess960 castles use king-to-rook input to distinguish a one-square king
// move from castling, including when the king stays on its current square.
export function moveInput(move) {
  return {from:move.from, to:move.rookFrom || move.to, promotion:move.promotion || 'q'};
}
