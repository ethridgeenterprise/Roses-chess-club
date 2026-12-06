import {
  ratedAction,
  getComputerRating
} from './computer-rated-ui.js';

import {
  getPracticeOwner,
  savePracticeGame
} from './practice-history.js';

import {Chess,createGame,moveInput} from './chess-game.js';
import {computerOutcome,computerDrawClaim} from './computer-rules.js';
import {Chessboard,BORDER_TYPE} from './vendor/cm-chessboard/src/Chessboard.js';
import {Markers,MARKER_TYPE} from './vendor/cm-chessboard/src/extensions/markers/Markers.js';

const $ = id=>document.getElementById(id);
let game = new Chess();
let deathMatch = false;
let practiceResult = null;
let declinedDraw = null;
const ended = () => (ratedMode && ratedGame?.result ? ratedGame : null) ||
  practiceResult || computerOutcome(game, !ratedMode && deathMatch);
const selectedMarker = {class:'practice-selected',slice:'markerFrame'};
const recessedMarker = {class:'practice-recessed',slice:'markerSquare'};
const lastMarker = {class:'practice-last',slice:'markerFrame'};
const checkMarker = {class:'practice-check',slice:'markerSquare'};
let human = 'w';
let level = 2;
let selected = null;
let thinking = false;
let worker = null;
let requestId = 0;

let practiceGameId = crypto.randomUUID();
let practiceOwner = getPracticeOwner();
let practiceSaveStarted = false;

async function autoSavePractice(){
  if(ratedMode || !ended() || practiceSaveStarted) return;
  if(!game.history().length) return;

  practiceSaveStarted = true;

  const id = practiceGameId;

  const result = ended().result;
  game.setHeader('Result', result);

  const record = {
    id,
    difficulty: level,
    side: human,
    result,
    pgn: game.pgn(),
    finished_at: new Date().toISOString()
  };

  try {
    const owner = await practiceOwner;
    const saved = await savePracticeGame(record, owner);

    if(saved && id === practiceGameId){
      $('computerExportStatus').textContent =
        'Game automatically saved to My Chess Room!';
    }
  } catch(error){
    console.error('Practice save failed:', error);

    if(id === practiceGameId){
      practiceSaveStarted = false;
      $('computerExportStatus').textContent =
        'Automatic save failed. Manual saving is available.';
    }
  }
}


const board = new Chessboard($('computerBoard'),{
  position:game.fen(),
  orientation:human,
  assetsUrl:'/vendor/cm-chessboard/assets/',
  style:{
    cssClass:'chessboard-js',
    borderType:BORDER_TYPE.thin,
    showCoordinates:true,
    pieces:{file:'pieces/standard.svg'},
    animationDuration:150
  },
  extensions:[{class:Markers,props:{autoMarkers:null}}]
});


let ratedMode = false;
let ratedGame = null;
let ratedBusy = false;
let ratedUncertain = false;

async function refreshComputerRating(){
  try {
    const stats = await getComputerRating();
    $('computerRating').textContent = stats.rating;
  } catch {
    $('computerRating').textContent = 'Sign in required';
  }
}

function applyRatedState(state){
  if (ratedGame?.id !== state.id) declinedDraw = null;
  ratedGame = state;
  ratedMode = true;

  game = new Chess();

  if(state.pgn)
    game.loadPgn(state.pgn);

  human = state.side;
  level = state.level;
  selected = null;

  $('computerMode').value = 'rated';
  $('computerLevel').value = String(level);
  $('computerSide').value = human;
  $('computerVariant').value = game.variant;
  $('computerDrawRules').value = 'standard';
  deathMatch = false;
  practiceResult = null;

  $('computerRatingPanel').hidden = false;
  $('computerOpponentRating').textContent =
    state.opponentRating;

  $('computerResign').hidden = !!state.result;

  const locked = !state.result || !state.saved;

  $('computerMode').disabled = locked;
  $('computerLevel').disabled = locked;
  $('computerSide').disabled = locked;
  $('computerVariant').disabled = locked;
  $('computerDrawRules').disabled = true;
  $('computerNew').disabled = locked;

  board.setOrientation(human,false);
  paint();

  $('computerRetry').hidden =
    state.saved ||
    (!state.result && state.turn === human);

  if(state.result){
    const won =
      (state.result === '1-0' && human === 'w') ||
      (state.result === '0-1' && human === 'b');

    $('computerStatus').textContent =
      state.result === '1/2-1/2'
      ? 'Rated game drawn.'
      : won ? 'You win!' : 'Computer wins.';

    if(!state.saved){
      $('computerStatus').textContent +=
        ' — Rating save pending.';
    }
  }

  if(state.rating){
    const change = state.rating.change;

    $('computerRating').textContent =
      state.rating.rating_after;

    $('computerRatingChange').textContent =
      'Rating change: ' +
      (change > 0 ? '+' : '') + change;
  }
}

async function ratedRequest(event,payload = {}){
  if(ratedBusy) return;

  const isMove = event === 'computerRatedMove';
  const previousState = ratedGame;

  if(isMove){
    if(ratedUncertain) return;

    try {
      game.move({
        from:payload.from,
        to:payload.to,
        promotion:payload.promotion
      });
    } catch {
      paint();
      $('computerStatus').textContent = 'Illegal move.';
      return;
    }
  }

  ratedBusy = true;
  thinking = true;
  selected = null;
  let reconciled = false;

  $('computerRetry').hidden = true;

  if(isMove){
    paint();
    $('computerStatus').textContent =
      ended()
      ? 'Confirming result...'
      : 'Computer is thinking…';
  } else {
    $('computerStatus').textContent =
      'Synchronizing rated game...';
  }

  const started = performance.now();

  try {
    const reply = await ratedAction(event,payload);

    if(isMove){
      const remaining = 350 - (performance.now() - started);

      if(remaining > 0)
        await new Promise(resolve =>
          setTimeout(resolve, remaining)
        );
    }

    thinking = false;

    if(!reply.ok && (isMove || ratedUncertain))
      throw new Error(reply.error || 'Synchronization failed.');

    if(reply.game){
      applyRatedState(reply.game);
      ratedUncertain = false;
      reconciled = true;
    }

    if(!reply.ok)
      throw new Error(reply.error);

    if((isMove || ratedUncertain) && !reconciled)
      throw new Error('Game synchronization required.');

    return reply;

  } catch(error){
    thinking = false;

    if(isMove && !reconciled && previousState){
      ratedUncertain = true;
      applyRatedState(previousState);
    }

    $('computerStatus').textContent =
      ratedUncertain
      ? 'Connection interrupted. Retry to synchronize.'
      : error.message || 'Rated game unavailable.';

    $('computerRetry').hidden = false;

  } finally {
    thinking = false;
    ratedBusy = false;
    $('computerAcceptDraw').disabled = ratedUncertain;
  }
}


const replayGame = new Chess();
let replayBoard = null;
let replayMoves = [];
let replayIndex = 0;

function getReplayBoard(){
  if(!replayBoard){
    replayBoard = new Chessboard($('computerReplayBoard'),{
      position:replayGame.fen(),
      orientation:'w',
      assetsUrl:'/vendor/cm-chessboard/assets/',
      style:{
        cssClass:'chessboard-js',
        borderType:BORDER_TYPE.thin,
        showCoordinates:true,
        pieces:{file:'pieces/standard.svg'},
        animationDuration:150
      },
      extensions:[{class:Markers,props:{autoMarkers:null}}]
    });
  }
  return replayBoard;
}

function paint(){
  board.setPosition(game.fen(),false);
  board.removeMarkers();
  const last = game.history({verbose:true}).at(-1);
  if(last){
    board.addMarker(MARKER_TYPE.frame,last.from);
    board.addMarker(recessedMarker,last.to);
    board.addMarker(lastMarker,last.to);
  }
  if(selected) board.addMarker(selectedMarker,selected);
  if(game.isCheck()){
    for(const row of game.board()){
      for(const piece of row){
        if(piece?.type==='k' && piece.color===game.turn()){
          board.addMarker(checkMarker,piece.square);
        }
      }
    }
  }
  let text;
  if(game.isCheckmate()){
    text = game.turn()===human ? 'Checkmate — computer wins.' : 'Checkmate — you win!';
  }else if(ended()){
    const end = (ratedMode && ratedGame?.result)
      ? ratedGame : ended();
    text = 'Game drawn — ' + end.reason + '.';
  }else{
    text = thinking ? 'Computer is thinking…' :
      game.turn()===human ? 'Your turn' : "Computer's turn";
    if(game.isCheck()) text += ' — Check!';
  }
  $('computerStatus').textContent = text;
  $('computerVariantNote').hidden = game.variant !== 'chess960';
  const claim = computerDrawClaim(game);
  if (!claim) declinedDraw = null;
  $('computerDrawOffer').hidden = !!ended() || thinking ||
    game.turn() !== human || !claim || declinedDraw === claim;
  $('computerDrawMessage').textContent = claim
    ? 'A draw is available by ' + claim + '. Accept it, or keep playing.' : '';
  $('computerAcceptDraw').disabled = ratedBusy || ratedUncertain;
  updateCapturedPieces();
  void autoSavePractice();
  $('computerMoves').textContent = game.history()
    .map((move,i)=>(i%2===0 ? `${Math.floor(i/2)+1}. ` : '')+move)
    .join('  ');
}

function updateCapturedPieces(){
  const symbols = {
    w: {p:'♙',n:'♘',b:'♗',r:'♖',q:'♕'},
    b: {p:'♟',n:'♞',b:'♝',r:'♜',q:'♛'}
  };

  const captured = {w:[],b:[]};

  for(const move of game.history({verbose:true})){
    if(move.captured){
      captured[move.color].push(
        symbols[move.color === 'w' ? 'b' : 'w'][move.captured]
      );
    }
  }

  $('computerCapturedWhite').textContent =
    captured.w.join(' ') || 'None';

  $('computerCapturedBlack').textContent =
    captured.b.join(' ') || 'None';
}

function failure(text){
  thinking = false;
  paint();
  $('computerStatus').textContent = text;
  $('computerRetry').hidden = false;
}

function think(){
  if(ratedMode || thinking || ended() || game.turn()===human) return;
  $('computerRetry').hidden = true;
  thinking = true;
  selected = null;
  paint();
  const fen = game.fen();
  const id = ++requestId;
  try{
    if(!worker){
      worker = level >= 3
        ? new Worker('/stockfish-worker.js')
        : new Worker('/computer-worker.js',{type:'module'});
      worker.onmessage = event=>{
        const result = event.data;
        if(result.id!==requestId || result.fen!==game.fen()) return;
        if(result.error || !result.move){
          failure(result.error || 'No computer move was returned.');
          return;
        }
        try{
          game.move(result.move);
          thinking = false;
          paint();
        }catch{
          failure('The computer returned an invalid move. Please retry.');
        }
      };
      worker.onerror = event=>{
        event.preventDefault();
        worker?.terminate();
        worker = null;
        failure('The computer could not load. Check your connection and retry.');
      };
    }
    worker.postMessage({id,fen,level,variant:game.variant,deathMatch});
  }catch{
    worker?.terminate();
    worker = null;
    failure('This browser could not start the computer. Please retry.');
  }
}

$('computerBoard').addEventListener('click',event=>{
  if(thinking || ratedBusy || ratedUncertain || ended() ||
       ratedGame?.result || game.turn()!==human) return;
  const square = event.target.closest('[data-square]')?.getAttribute('data-square');
  if(!square || !/^[a-h][1-8]$/.test(square)) return;
  const piece = game.get(square);
  if(selected===square){
    selected = null;
    paint();
    return;
  }
  const castling = selected && game.variant === 'chess960' &&
    game.moves({verbose:true}).some(move => move.from === selected && move.rookFrom === square);
  if(piece?.color===human && !castling){
    selected = square;
    paint();
    return;
  }
  if(!selected) return;

  if(ratedMode){
    const from = selected;
    selected = null;

    void ratedRequest('computerRatedMove',{
      id:ratedGame.id,
      from,
      to:square,
      promotion:$('computerPromotion').value
    });

    return;
  }

  try{
    game.move({
      from:selected,to:square,
      promotion:$('computerPromotion').value
    });
    selected = null;
    paint();
    think();
  }catch{
    $('computerStatus').textContent = 'That move is not legal. Choose another square.';
  }
});

$('computerCopyMoves').onclick = async () => {
  const moves = $('computerMoves').textContent.trim();
  const status = $('computerExportStatus');

  if (!moves) {
    status.textContent = 'Play a move first.';
    return;
  }

  try {
    await navigator.clipboard.writeText(moves);
    status.textContent = 'Moves copied!';
  } catch {
    status.textContent = 'Could not copy moves. Please select and copy them manually.';
  }
};

$('computerDownloadPgn').onclick = () => {
  const status = $('computerExportStatus');

  if (!game.history().length) {
    status.textContent = 'Play a move first.';
    return;
  }

  const pgn = game.pgn();
  const blob = new Blob([pgn + '\n'], {
    type: 'application/x-chess-pgn'
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');

  link.href = url;
  link.download = 'roses-chess-club-game.pgn';
  document.body.appendChild(link);
  link.click();
  link.remove();

  setTimeout(() => URL.revokeObjectURL(url), 1000);
  status.textContent = 'PGN downloaded!';
};


const savedGamesKey = 'rosesChessClubPracticeGames';

function readSavedGames(){
  try {
    const games = JSON.parse(localStorage.getItem(savedGamesKey) || '[]');
    return Array.isArray(games) ? games : [];
  } catch {
    return [];
  }
}

function updateReplayPosition(){
  replayGame.reset();

  for(let i = 0; i < replayIndex; i++){
    const move = replayMoves[i];
    replayGame.move(moveInput(move));
  }

  const replay = getReplayBoard();
  replay.setPosition(replayGame.fen(), false);
  replay.removeMarkers();

  if(replayIndex > 0){
    const last = replayMoves[replayIndex - 1];
    replay.addMarker(MARKER_TYPE.frame, last.from);
    replay.addMarker(recessedMarker, last.to);
    replay.addMarker(lastMarker, last.to);

    const moveNumber = Math.ceil(replayIndex / 2);
    const notation = replayIndex % 2
      ? moveNumber + '. ' + last.san
      : moveNumber + '... ' + last.san;

    $('computerReplayStatus').textContent =
      notation + ' — Move ' + replayIndex +
      ' of ' + replayMoves.length;
  } else {
    $('computerReplayStatus').textContent =
      'Starting position — ' + replayMoves.length +
      ' moves to replay.';
  }

  $('computerReplayStart').disabled = replayIndex === 0;
  $('computerReplayBack').disabled = replayIndex === 0;
  $('computerReplayNext').disabled =
    replayIndex === replayMoves.length;
  $('computerReplayEnd').disabled =
    replayIndex === replayMoves.length;
}

$('computerReplayStart').onclick = () => {
  replayIndex = 0;
  updateReplayPosition();
};

$('computerReplayBack').onclick = () => {
  if(replayIndex > 0) replayIndex--;
  updateReplayPosition();
};

$('computerReplayNext').onclick = () => {
  if(replayIndex < replayMoves.length) replayIndex++;
  updateReplayPosition();
};

$('computerReplayEnd').onclick = () => {
  replayIndex = replayMoves.length;
  updateReplayPosition();
};

$('computerReplayClose').onclick = () => {
  $('computerReplayRoom').hidden = true;
};

function openSavedReplay(saved){
  const loaded = new Chess();

  try {
    loaded.loadPgn(saved.pgn);
  } catch {
    $('computerExportStatus').textContent =
      'Could not open this saved game.';
    return;
  }

  replayMoves = loaded.history({verbose:true});
  replayIndex = 0;
  replayGame.load(loaded.initialFen, {variant:loaded.variant});

  const room = $('computerReplayRoom');
  room.hidden = false;

  $('computerReplayTitle').textContent = saved.name;
  $('computerReplayStatus').textContent =
    'Starting position — ' + replayMoves.length + ' moves to replay.';

  const replay = getReplayBoard();
  replay.setOrientation(saved.side === 'b' ? 'b' : 'w', false);
  updateReplayPosition();

  room.scrollIntoView({behavior:'smooth',block:'start'});
}

function showSavedGames(){
  const container = $('computerSavedGames');
  const games = readSavedGames();
  container.replaceChildren();

  if (!games.length) {
    container.textContent = 'No saved games yet.';
    return;
  }

  for (const saved of games) {
    const entry = document.createElement('p');
    const name = document.createElement('strong');
    name.textContent = saved.name;

    const details = document.createElement('span');
    details.textContent = ' — ' + saved.date + ' · ' + saved.difficulty;

    const replayButton = document.createElement('button');
    replayButton.type = 'button';
    replayButton.textContent = 'Replay';
    replayButton.onclick = () => openSavedReplay(saved);

    const downloadButton = document.createElement('button');
    downloadButton.type = 'button';
    downloadButton.textContent = 'Download';
    downloadButton.onclick = () => {
      const blob = new Blob([saved.pgn + '\n'], {
        type: 'application/x-chess-pgn'
      });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = saved.name.replace(/[^a-z0-9_-]/gi, '_') + '.pgn';
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    };

    const deleteButton = document.createElement('button');
    deleteButton.type = 'button';
    deleteButton.textContent = 'Delete';
    deleteButton.onclick = () => {
      if(!confirm('Delete saved game "' + saved.name + '"?')) return;

      const remaining = readSavedGames().filter(
        item => item.id !== saved.id
      );

      try {
        localStorage.setItem(savedGamesKey, JSON.stringify(remaining));
        $('computerReplayRoom').hidden = true;
        showSavedGames();
        $('computerExportStatus').textContent = 'Saved game deleted.';
      } catch {
        $('computerExportStatus').textContent =
          'Could not delete saved game.';
      }
    };

    entry.append(
      name, details, ' ',
      replayButton, ' ',
      downloadButton, ' ',
      deleteButton
    );
    container.appendChild(entry);
  }
}

$('computerSaveGame').onclick = () => {
  const status = $('computerExportStatus');

  if (!game.history().length) {
    status.textContent = 'Play a move before saving.';
    return;
  }

  const suggestedName = 'Practice Game ' +
    new Date().toLocaleDateString();

  const enteredName = prompt('Name this game:', suggestedName);
  if (enteredName === null) return;

  const name = enteredName.trim() || suggestedName;

  const difficultyNames = {
    1:'Beginner',
    2:'Casual',
    3:'Intermediate',
    4:'Advanced',
    5:'Expert'
  };

  const saved = {
    id: crypto.randomUUID(),
    name,
    date: new Date().toLocaleString(),
    difficulty: difficultyNames[level] || 'Unknown',
    side: human,
    pgn: game.pgn()
  };

  const games = readSavedGames();
  games.unshift(saved);

  try {
    localStorage.setItem(savedGamesKey, JSON.stringify(games));
    showSavedGames();
    status.textContent = 'Game saved to My Game Collection!';
  } catch {
    status.textContent = 'Could not save. Browser storage may be full or unavailable.';
  }
};

showSavedGames();

$('computerRetry').onclick = () => {
  if(ratedMode && ratedGame){
    void ratedRequest('computerRatedRetry',{
      id:ratedGame.id
    });
  } else {
    think();
  }
};
$('computerNew').onclick = async ()=>{
  if(ratedBusy) return;

  if($('computerMode').value === 'rated'){
    if(!ratedMode && game.history().length &&
       !ended() &&
       !confirm('Leave this practice game?')) return;

    requestId++;
    worker?.terminate();
    worker = null;
    thinking = false;

    $('computerRatingChange').textContent = '';

    await ratedRequest('computerRatedStart',{
      level:Number($('computerLevel').value),
      side:$('computerSide').value,
      variant:$('computerVariant').value
    });

    await refreshComputerRating();
    return;
  }

  if(game.history().length && !ended() &&
    !confirm('Start a new practice game?')) return;
  ratedMode = false;
  ratedGame = null;
  $('computerRatingPanel').hidden = true;
  $('computerResign').hidden = true;
  requestId++;
  worker?.terminate();
  worker = null;
  thinking = false;
  selected = null;
  game = createGame($('computerVariant').value);
  deathMatch = $('computerDrawRules').value === 'deathmatch';
  practiceResult = null;
  declinedDraw = null;
  practiceGameId = crypto.randomUUID();
  practiceOwner = getPracticeOwner();
  practiceSaveStarted = false;
  human = $('computerSide').value;
  level = Number($('computerLevel').value);
  $('computerRetry').hidden = true;
  board.setOrientation(human,false);
  paint();
  think();
};

$('computerLevel').addEventListener('change', () => {
  const previous = level;
  $('computerNew').click();
  if (level === previous) {
    $('computerLevel').value = String(previous);
  }
});

paint();


$('computerResign').onclick = async () => {
  if(!ratedGame || ratedGame.result) return;

  if(!confirm('Resign and accept a rating loss?')) return;

  await ratedRequest('computerRatedResign',{
    id:ratedGame.id
  });
};

$('computerMode').addEventListener('change',()=>{
  const rated = $('computerMode').value === 'rated';
  $('computerDrawRules').disabled = rated;
  if (rated) $('computerDrawRules').value = 'standard';

  $('computerRatingPanel').hidden = !rated;

  if(rated){
    $('computerOpponentRating').textContent =
      [0,800,1200,1600,2000,2400][
        Number($('computerLevel').value)
      ];

    void refreshComputerRating();
  }
});

$('computerAcceptDraw').onclick = async () => {
  if (thinking || ratedBusy || ratedUncertain || ended() || game.turn() !== human) return;
  const reason = computerDrawClaim(game);
  if (!reason) return;
  if (ratedMode) {
    await ratedRequest('computerRatedDraw', {id:ratedGame.id});
  } else {
    practiceResult = {result:'1/2-1/2', reason:reason + ' accepted'};
    game.setHeader('Result', practiceResult.result);
    paint();
  }
};
$('computerKeepPlaying').onclick = () => {
  declinedDraw = computerDrawClaim(game);
  paint();
};


// Recover unfinished rated computer games.
async function recoverRatedGame(){
  try {
    await getComputerRating();

    const reply = await ratedRequest(
      'computerRatedResume'
    );

    if(reply?.game){
      if(!reply.game.result || !reply.game.saved){
        await refreshComputerRating();

        if(reply.game.turn !== reply.game.side ||
           reply.game.result){
          await ratedRequest('computerRatedRetry',{
            id:reply.game.id
          });
        }
      }
    }
  } catch {
    // Guests can continue playing unrated games.
  }
}

void recoverRatedGame();
