import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../public/vendor/three/three.module.min.js';
import {parsePlacement,squarePosition,positionCamera,createBoard,createPieceLibrary,START_POSITION,disposeObjects} from '../public/board3d-model.js';
import {readBoardPreferences,saveBoardPreferences,BOARD_PREFERENCE_KEY} from '../public/board-preferences.js';
import {chess960Fen} from '../public/chess-game.js';

test('rendered positions match standard and Fischer Random FENs, including promotions',()=>{
  const start=parsePlacement(START_POSITION);
  assert.equal(start.size,32);assert.equal(start.get('a1'),'wr');assert.equal(start.get('e8'),'bk');
  for(const i of [0,42,518,959]) {
    const fen=chess960Fen(i),pieces=parsePlacement(fen);
    assert.equal(pieces.size,32);
    assert.equal([...pieces.values()].filter(p=>p==='wk').length,1);
  }
  const promoted=parsePlacement('Q6k/8/8/8/8/8/8/7K w - - 0 1');
  assert.equal(promoted.get('a8'),'wq');assert.equal(promoted.size,3);
  assert.throws(()=>parsePlacement('8/8/8/8/8/8/8/9'));
});

test('every visible tile is picked correctly from white, black, rotated and overhead views',()=>{
  const board=createBoard();board.updateMatrixWorld(true);
  const camera=new T.OrthographicCamera(-5,5,5,-5,.1,60),ray=new T.Raycaster();
  for(const orientation of ['w','b'])for(const angle of ['angled','overhead'])for(const rotation of [0,Math.PI/4,-Math.PI/2]) {
    positionCamera(camera,1.08,orientation,angle,rotation);
    for(const file of 'abcdefgh')for(let rank=1;rank<=8;rank++) {
      const square=file+rank,screen=squarePosition(square).project(camera);
      assert.ok(Math.abs(screen.x)<1&&Math.abs(screen.y)<1,`${square} fits on screen`);
      ray.setFromCamera(new T.Vector2(screen.x,screen.y),camera);
      assert.equal(ray.intersectObjects(board.userData.tiles)[0]?.object.userData.square,square);
    }
  }
  positionCamera(camera,1.08,'w');const white=squarePosition('a1').project(camera).x;
  positionCamera(camera,1.08,'b');const black=squarePosition('a1').project(camera).x;
  assert.ok(white<0&&black>0);
  disposeObjects(board);
});

test('sculpted pieces fit their square and have distinct king, queen, knight, rook and pawn heights',()=>{
  const models=createPieceLibrary(),heights={};
  for(const color of ['w','b'])for(const type of 'prnbqk') {
    const model=models[color][type],box=new T.Box3().setFromObject(model),size=box.getSize(new T.Vector3());
    assert.ok(size.x<.9&&size.z<.9);assert.ok(size.y>.7&&size.y<1.6);
    assert.ok(Number.isFinite(size.x+size.y+size.z));
    heights[type]=size.y;
    if(color==='w')assert.ok(model.children[0].material.color.r>models.b[type].children[0].material.color.r);
  }
  assert.ok(heights.k>heights.q&&heights.q>heights.p&&heights.n>heights.r);
  disposeObjects(...Object.values(models).flatMap(p=>Object.values(p)));
});

test('solid borders surround all 64 squares without replacing the selectable tiles',()=>{
  const board=createBoard(),grid=board.getObjectByName('square-borders');
  assert.equal(board.userData.tiles.length,64);
  assert.equal(new Set(board.userData.tiles.map(tile=>tile.userData.square)).size,64);
  assert.equal(grid.children.length,18);
  const edges=Array.from({length:9},(_,i)=>i-4);
  assert.deepEqual(grid.children.filter(line=>line.rotation.y===0).map(line=>line.position.x),edges);
  assert.deepEqual(grid.children.filter(line=>line.rotation.y!==0).map(line=>line.position.z),edges);
  for(const line of grid.children) {
    assert.ok(!board.userData.tiles.includes(line));
    assert.ok(line.position.y-line.geometry.parameters.height/2>.09);
    assert.equal(line.material.toneMapped,false);
  }
  disposeObjects(board);
});

test('view choice persists and remains usable when storage is unavailable or corrupt',()=>{
  let value=null;
  const storage={getItem:key=>{assert.equal(key,BOARD_PREFERENCE_KEY);return value;},setItem:(key,v)=>{value=v;}};
  assert.deepEqual(readBoardPreferences(storage),{mode:'3d',angle:'angled'});
  saveBoardPreferences(storage,{mode:'2d',angle:'overhead'});
  assert.deepEqual(readBoardPreferences(storage),{mode:'2d',angle:'overhead'});
  value='not json';assert.equal(readBoardPreferences(storage).mode,'3d');
  const blocked={getItem(){throw Error('blocked');},setItem(){throw Error('blocked');}};
  assert.doesNotThrow(()=>saveBoardPreferences(blocked,{mode:'2d'}));
  assert.equal(readBoardPreferences(blocked).mode,'3d');
});
