import test from 'node:test';
import assert from 'node:assert/strict';
import {Chess,createGame,chess960Fen,moveInput} from '../public/chess-game.js';
import {computerOutcome,computerDrawClaim,repetitionCount} from '../public/computer-rules.js';
import {encodeRoom,decodeRoom} from '../room-store.js';
import {computerMove} from '../computer-engine.js';

test('all 960 arrangements are distinct, symmetric and obey Fischer Random placement', () => {
  const seen = new Set();
  for (let i=0;i<960;i++) {
    const fen=chess960Fen(i), ranks=fen.split(' ')[0].split('/'), row=ranks[7];
    seen.add(row);
    assert.equal(ranks[0],row.toLowerCase());
    assert.equal([...row].filter(p=>p==='K').length,1);
    const bishops=[...row].map((p,i)=>p==='B'?i:-1).filter(i=>i>=0);
    assert.notEqual(bishops[0]%2,bishops[1]%2);
    assert.ok(row.indexOf('R')<row.indexOf('K'));
    assert.ok(row.lastIndexOf('R')>row.indexOf('K'));
    assert.ok(createGame('chess960',i).moves().length>=18);
  }
  assert.equal(seen.size,960);
  assert.equal(chess960Fen(518),new Chess().fen());
});

test('standard chess keeps its original move rules', () => {
  const g=createGame();
  assert.equal(g.perft(3),8902);
  for (const m of ['e4','a6','e5','d5','exd6']) g.move(m);
  assert.equal(g.get('d5'),undefined);
  assert.equal(g.get('d6').type,'p');
});

test('Chess960 castles with a stationary king, stationary rook, swap and one-square king move', () => {
  for (const [fen,from,rook,kingTo,rookTo] of [
    ['4k3/8/8/8/8/8/8/R5KR w KQ - 0 1','g1','h1','g1','f1'],
    ['4k3/8/8/8/8/8/8/4KR2 w K - 0 1','e1','f1','g1','f1'],
    ['4k3/8/8/8/8/8/8/5KR1 w K - 0 1','f1','g1','g1','f1'],
    ['4k3/8/8/8/8/8/8/R2K4 w Q - 0 1','d1','a1','c1','d1'],
    ['r5kr/8/8/8/8/8/8/4K3 b kq - 0 1','g8','a8','c8','d8']
  ]) {
    const g=new Chess(fen,{variant:'chess960'}),before=g.fen();
    const castle=g.move({from,to:rook});
    assert.equal(castle.rookFrom,rook);
    assert.equal(g.get(kingTo).type,'k');
    assert.equal(g.get(rookTo).type,'r');
    const loaded=new Chess(); loaded.loadPgn(g.pgn());
    assert.equal(loaded.variant,'chess960');
    assert.equal(loaded.fen(),g.fen());
    loaded.reset(); loaded.move(moveInput(castle));
    assert.equal(loaded.fen(),g.fen());
    g.undo(); assert.equal(g.fen(),before);
  }
});

test('Chess960 forbids castling through attack, out of check or through occupied squares', () => {
  for (const fen of [
    '4kr2/8/8/8/8/8/8/4K2R w K - 0 1',
    'k3r3/8/8/8/8/8/8/4K2R w K - 0 1',
    '4k3/8/8/8/8/8/8/4KB1R w K - 0 1'
  ]) {
    const g=new Chess(fen,{variant:'chess960'});
    assert.throws(()=>g.move({from:'e1',to:'h1'}));
  }
});

test('room persistence restores Chess960 variant, initial array, moves and repetition', () => {
  const g=createGame('chess960',42);
  for(let i=0;i<8;i++) g.move(moveInput(g.moves({verbose:true})[i%g.moves().length]));
  const r={game:g,roomCode:'FRC123',players:{w:'white',b:'black'},remaining:{w:100,b:100},since:null};
  const restored=decodeRoom(encodeRoom(r));
  assert.equal(restored.game.variant,'chess960');
  assert.equal(restored.game.initialFen,g.initialFen);
  assert.equal(restored.game.fen(),g.fen());
  assert.deepEqual(restored.game.history(),g.history());
});

test('threefold and 50 moves offer optional draws, with later automatic limits in standard mode', () => {
  const g=new Chess();
  const cycle=()=>{for(const m of ['Nf3','Nf6','Ng1','Ng8'])g.move(m);};
  cycle();cycle();
  assert.equal(repetitionCount(g),3);
  assert.equal(computerDrawClaim(g),'threefold repetition');
  assert.equal(computerOutcome(g),null);
  cycle();cycle();
  assert.equal(computerOutcome(g).reason,'fivefold repetition');
  assert.equal(computerOutcome(g,true),null);
  const fifty=new Chess('4k3/8/8/8/8/8/8/R3K3 w - - 100 51');
  assert.equal(computerDrawClaim(fifty),'50-move rule');
  assert.equal(computerOutcome(fifty),null);
  const seventyFive=new Chess('4k3/8/8/8/8/8/8/R3K3 w - - 150 76');
  assert.equal(computerOutcome(seventyFive).reason,'75-move rule');
  assert.equal(computerOutcome(seventyFive,true),null);
});

test('death match still respects checkmate, stalemate and impossible checkmates', () => {
  const mate=new Chess();
  for(const m of ['f3','e5','g4','Qh4#'])mate.move(m);
  assert.deepEqual(computerOutcome(mate,true),{result:'0-1',reason:'checkmate'});
  const stale=new Chess('7k/5K2/6Q1/8/8/8/8/8 b - - 0 1');
  assert.equal(computerOutcome(stale,true).reason,'stalemate');
  const kings=new Chess('7k/8/5K2/8/8/8/8/8 b - - 0 1');
  assert.equal(computerOutcome(kings,true).reason,'insufficient material');
});

test('Stockfish returns legal moves after the optional 50-move threshold and in Chess960', async () => {
  for(const [fen,variant] of [
    ['4k3/8/8/8/8/8/8/R3K3 w - - 100 51','standard'],
    [chess960Fen(42),'chess960']
  ]) {
    const g=new Chess(fen,{variant});
    const move=await computerMove(fen,1,{variant});
    assert.ok(g.move(move));
  }
});
