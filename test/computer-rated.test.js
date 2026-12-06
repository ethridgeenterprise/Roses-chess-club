import test from 'node:test';
import assert from 'node:assert/strict';
import {installComputerRated} from '../computer-rated.js';
import {Chess} from '../public/chess-game.js';

function harness(game) {
  let row=game?{user_id:'rose',game_id:'game1',difficulty:1,side:'w',pgn:game.pgn(),result:null,saved:false}:null;
  let records=0,engineCalls=0;
  const db={from(){return {
    select(){return this;},eq(){return this;},
    async maybeSingle(){return {data:structuredClone(row),error:null};},
    async upsert(value){row=structuredClone(value);return {error:null};}
  };},async rpc(){records++;return {data:{rating_after:1200,change:0},error:null};}};
  const handlers={};
  const socket={data:{clubMember:{id:'rose',display_name:'Rose'},clubMemberExpires:Date.now()+60000},on(event,fn){handlers[event]=fn;}};
  installComputerRated({on(event,fn){fn(socket);}}, {database:db,chooseMove:async()=>{
    engineCalls++;
    const g=new Chess();g.loadPgn(row.pgn);
    return g.moves({verbose:true})[0];
  }});
  return {call:(event,payload={id:'game1'})=>new Promise(resolve=>handlers[event](payload,resolve)),
    row:()=>row,records:()=>records,engineCalls:()=>engineCalls};
}

function repeated(cycles=2){
  const g=new Chess();
  for(let i=0;i<cycles;i++)for(const m of ['Nf3','Nf6','Ng1','Ng8'])g.move(m);
  return g;
}

test('rated resume offers threefold without ending or saving a draw; a legal move continues play', async()=>{
  const h=harness(repeated());
  const resume=await h.call('computerRatedResume');
  assert.equal(resume.game.result,null);
  assert.equal(resume.game.drawClaim,'threefold repetition');
  const moved=await h.call('computerRatedMove',{id:'game1',from:'e2',to:'e4'});
  assert.equal(moved.ok,true);
  assert.equal(moved.game.result,null);
  assert.equal(moved.game.history.length,10);
  assert.equal(h.engineCalls(),1);
  assert.equal(h.records(),0);
});

test('accepting an optional rated draw persists it and records the rating once',async()=>{
  const h=harness(repeated());
  const accepted=await h.call('computerRatedDraw');
  assert.equal(accepted.ok,true);
  assert.equal(accepted.game.result,'1/2-1/2');
  assert.equal(accepted.game.reason,'threefold repetition accepted');
  assert.equal(accepted.game.saved,true);
  assert.equal(h.records(),1);
  await h.call('computerRatedDraw');
  assert.equal(h.records(),1);
});

test('rated draw requests cannot finish an ineligible game',async()=>{
  const h=harness(new Chess());
  const reply=await h.call('computerRatedDraw');
  assert.equal(reply.ok,false);
  assert.equal(h.row().result,null);
  assert.equal(h.records(),0);
});

test('rated games retain mandatory fivefold even when a client requests death match',async()=>{
  const h=harness(repeated(4));
  const reply=await h.call('computerRatedRetry',{id:'game1',deathMatch:true});
  assert.equal(reply.game.reason,'fivefold repetition');
  assert.equal(reply.game.saved,true);
  assert.equal(h.engineCalls(),0);
});

test('rated Chess960 starts and restores using the PGN metadata without a schema change',async()=>{
  const h=harness();
  const start=await h.call('computerRatedStart',{level:1,side:'w',variant:'chess960'});
  assert.equal(start.ok,true);
  assert.equal(start.game.variant,'chess960');
  assert.match(h.row().pgn,/\[Variant "Chess960"\]/);
  const resumed=await h.call('computerRatedResume');
  assert.equal(resumed.game.variant,'chess960');
  assert.equal(resumed.game.fen,start.game.fen);
});
