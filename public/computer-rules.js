export function repetitionCount(game) {
  const key = fen => fen.split(' ').slice(0,4).join(' ');
  const current = key(game.fen());
  const history = game.history({verbose:true});
  if (!history.length) return 1;
  return Number(key(history[0].before) === current) +
    history.filter(move => key(move.after) === current).length;
}

export function computerOutcome(game, deathMatch = false) {
  if (game.isCheckmate())
    return {result:game.turn() === 'w' ? '0-1' : '1-0', reason:'checkmate'};
  if (game.isStalemate()) return {result:'1/2-1/2', reason:'stalemate'};
  if (game.isInsufficientMaterial())
    return {result:'1/2-1/2', reason:'insufficient material'};
  if (!deathMatch) {
    if (repetitionCount(game) >= 5)
      return {result:'1/2-1/2', reason:'fivefold repetition'};
    if (Number(game.fen().split(' ')[4]) >= 150)
      return {result:'1/2-1/2', reason:'75-move rule'};
  }
  return null;
}

export function computerDrawClaim(game) {
  if (repetitionCount(game) >= 3) return 'threefold repetition';
  if (Number(game.fen().split(' ')[4]) >= 100) return '50-move rule';
  return null;
}
