import * as T from './vendor/three/three.module.min.js';

export {START_POSITION} from './board-position.js';

export function parsePlacement(fen) {
  const ranks = String(fen).split(' ')[0].split('/');
  if (ranks.length !== 8) throw new Error('Invalid board position');
  const pieces = new Map();
  ranks.forEach((row,r) => {
    let file = 0;
    for (const p of row) {
      if (/^[1-8]$/.test(p)) file += Number(p);
      else if (/^[prnbqkPRNBQK]$/.test(p) && file < 8) {
        pieces.set('abcdefgh'[file++] + (8-r), (p===p.toUpperCase()?'w':'b')+p.toLowerCase());
      } else throw new Error('Invalid board position');
    }
    if (file !== 8) throw new Error('Invalid board position');
  });
  return pieces;
}

export function squarePosition(square) {
  if (!/^[a-h][1-8]$/.test(square)) throw new Error('Invalid square');
  return new T.Vector3(square.charCodeAt(0)-100.5, .095, 4.5-Number(square[1]));
}

export function positionCamera(camera, aspect, orientation='w', angle='angled', rotation=0) {
  const yaw = (orientation==='b'?Math.PI:0) + rotation;
  const elevation = (angle==='overhead'?82:56)*Math.PI/180;
  const extent = 9.35*(Math.abs(Math.cos(yaw))+Math.abs(Math.sin(yaw)));
  const height = Math.max(extent*Math.sin(elevation)+1.55, (extent+.8)/aspect);
  camera.left = -height*aspect/2; camera.right = height*aspect/2;
  camera.top = height/2; camera.bottom = -height/2;
  camera.position.set(Math.sin(yaw)*Math.cos(elevation)*20, Math.sin(elevation)*20, Math.cos(yaw)*Math.cos(elevation)*20);
  camera.lookAt(0,.32,0);
  camera.updateProjectionMatrix(); camera.updateMatrixWorld();
}

const mesh = (geometry,material,parent,x=0,y=0,z=0) => {
  const item = new T.Mesh(geometry,material);
  item.position.set(x,y,z); item.castShadow=true; item.receiveShadow=true;
  parent.add(item); return item;
};
const lathe = points => new T.LatheGeometry(points.map(([r,y])=>new T.Vector2(r,y)),32);
const base = [[0,0],[.25,0],[.30,.025],[.32,.065],[.31,.11],[.27,.15],[.26,.18],[.23,.20]];

export function createPieceLibrary(textures={}) {
  const models = {};
  for (const color of ['w','b']) {
    const body = new T.MeshStandardMaterial({color:color==='w'?0xc4873c:0x382117,map:textures.wood||null,metalness:0,roughness:.48});
    const detail = new T.MeshStandardMaterial({color:color==='w'?0x422919:0xe0b775,roughness:.55});
    const trim = new T.MeshStandardMaterial({color:color==='w'?0x51321d:0xc49a5d,metalness:.08,roughness:.5});
    models[color] = {};
    for (const type of 'prnbqk') {
      const group = new T.Group(); models[color][type] = group;
      mesh(lathe(base),body,group);
      mesh(new T.CylinderGeometry(.313,.317,.035,32),trim,group,0,.087,0);
      const stem = {
        // Keep the pawn low and round so it cannot be mistaken for a bishop.
        p:[[.23,.20],[.18,.24],[.12,.36],[.13,.43],[.18,.46],[.18,.49],[.11,.52],[0,.52]],
        // Give the rook a broad, straight castle body instead of a queen-like taper.
        r:[[.23,.20],[.22,.25],[.21,.54],[.29,.58],[.31,.63],[.31,.72],[0,.72]],
        n:[[.23,.20],[.22,.27],[.23,.31],[.23,.35],[0,.35]],
        b:[[.23,.20],[.19,.25],[.11,.60],[.15,.70],[.21,.74],[.21,.79],[.13,.82],[.18,.91],[.17,1.00],[.09,1.10],[.025,1.17],[0,1.18]],
        q:[[.23,.20],[.19,.26],[.105,.66],[.13,.77],[.22,.81],[.23,.86],[.14,.90],[.17,.96],[.25,1.08],[.25,1.12],[.16,1.12],[0,1.09]],
        k:[[.23,.20],[.19,.26],[.11,.69],[.14,.80],[.24,.84],[.24,.89],[.14,.93],[.15,1.00],[.20,1.04],[.20,1.09],[.08,1.12],[0,1.12]]
      }[type];
      mesh(lathe(stem),body,group);
      if (type==='p') {
        mesh(new T.SphereGeometry(.205,24,16),body,group,0,.665,0);
        mesh(new T.CylinderGeometry(.145,.18,.035,24),trim,group,0,.535,0);
      }
      if (type==='r') {
        // Four oversized battlements read clearly even on a small tablet screen.
        mesh(new T.CylinderGeometry(.31,.31,.055,32),trim,group,0,.73,0);
        for (let i=0;i<4;i++) {
          const a=Math.PI/4+i*Math.PI/2;
          const block=mesh(new T.BoxGeometry(.22,.22,.22),body,group,Math.sin(a)*.205,.83,Math.cos(a)*.205);
          block.rotation.y=a;
        }
      }
      if (type==='b') {
        // A gold collar and a bold diagonal mitre slash separate it from the pawn.
        mesh(new T.CylinderGeometry(.205,.205,.035,32),trim,group,0,.805,0);
        for (const side of [-1,1]) {
          const cut=mesh(new T.BoxGeometry(.055,.30,.018),detail,group,.02,1.025,side*.158);
          cut.rotation.z=-.44;
        }
      }
      if (type==='q') {
        // A wide gold crown with tall points makes the queen unmistakable.
        mesh(new T.CylinderGeometry(.255,.235,.055,32),trim,group,0,1.105,0);
        for (let i=0;i<8;i++) {
          const a=i*Math.PI/4;
          const point=mesh(new T.ConeGeometry(.072,.22,12),body,group,Math.sin(a)*.235,1.22,Math.cos(a)*.235);
          point.rotation.z=Math.sin(a)*.10;
          point.rotation.x=Math.cos(a)*.10;
          mesh(new T.SphereGeometry(.055,12,8),trim,group,Math.sin(a)*.245,1.34,Math.cos(a)*.245);
        }
        mesh(new T.SphereGeometry(.10,16,12),trim,group,0,1.29,0);
      }
      if (type==='k') {
        mesh(new T.BoxGeometry(.09,.31,.09),body,group,0,1.25,0);
        mesh(new T.BoxGeometry(.29,.085,.09),body,group,0,1.28,0);
        mesh(new T.CylinderGeometry(.15,.15,.025,32),trim,group,0,1.065,0);
      }
      if (type==='n') {
        const outline=new T.Shape();
        outline.moveTo(-.20,.33); outline.lineTo(-.23,.57);
        outline.quadraticCurveTo(-.28,.89,-.14,1.10);
        outline.lineTo(-.16,1.27); outline.lineTo(-.015,1.16);
        outline.lineTo(.08,1.21); outline.lineTo(.12,1.08);
        outline.lineTo(.29,.99); outline.lineTo(.38,.86);
        outline.quadraticCurveTo(.35,.79,.28,.80);
        outline.lineTo(.12,.84); outline.lineTo(.015,.70);
        outline.quadraticCurveTo(.02,.56,.20,.36); outline.closePath();
        const horse=new T.ExtrudeGeometry(outline,{depth:.21,bevelEnabled:true,bevelSize:.035,bevelThickness:.035,bevelSegments:3,steps:1,curveSegments:12});
        horse.translate(0,0,-.105); mesh(horse,body,group);
        for (const side of [-1,1]) {
          mesh(new T.SphereGeometry(.028,12,8),detail,group,.075,1.035,side*.145);
          const nostril=mesh(new T.SphereGeometry(.017,8,6),detail,group,.295,.891,side*.136);
          nostril.scale.y=.7;
        }
      }
    }
  }
  return models;
}

export function createBoard(textures={}) {
  const board=new T.Group();
  const wood=new T.MeshStandardMaterial({color:0x48251b,map:textures.frame||null,roughness:.45});
  const gold=new T.MeshStandardMaterial({color:0xc3a46b,metalness:.65,roughness:.35});
  mesh(new T.BoxGeometry(9.25,.18,9.25),wood,board,0,-.29,0);
  mesh(new T.BoxGeometry(9.18,.035,9.18),gold,board,0,-.181,0);
  mesh(new T.BoxGeometry(9.1,.20,9.1),wood,board,0,-.065,0);
  const materials=[
    new T.MeshStandardMaterial({color:0xe2d4bc,map:textures.light||null,roughness:.72}),
    new T.MeshStandardMaterial({color:0x85735f,map:textures.dark||null,roughness:.72})
  ];
  const tileGeometry=new T.BoxGeometry(.997,.09,.997);
  const tiles=[];
  for (let rank=0;rank<8;rank++) for (let file=0;file<8;file++) {
    const square='abcdefgh'[file]+(rank+1);
    const tile=mesh(tileGeometry,materials[(rank+file+1)%2],board,file-3.5,.045,3.5-rank);
    tile.userData.square=square; tile.castShadow=false; tiles.push(tile);
  }
  // Mesh strips stay clearly visible on mobile, where WebGL lines are often only one pixel wide.
  // Keep them out of the tile list so the borders never intercept square selection.
  const grid=new T.Group(); grid.name='square-borders';
  const borderMaterial=new T.MeshBasicMaterial({color:0x2c1b12,toneMapped:false});
  const borderGeometry=new T.BoxGeometry(.035,.008,8.035);
  for (let edge=-4;edge<=4;edge++) {
    const vertical=new T.Mesh(borderGeometry,borderMaterial);
    vertical.position.set(edge,.096,0); grid.add(vertical);
    const horizontal=new T.Mesh(borderGeometry,borderMaterial);
    horizontal.rotation.y=Math.PI/2; horizontal.position.set(0,.096,edge); grid.add(horizontal);
  }
  board.add(grid);
  for (const side of [-1,1]) {
    mesh(new T.BoxGeometry(8.15,.016,.018),gold,board,0,.047,side*4.065);
    mesh(new T.BoxGeometry(.018,.016,8.15),gold,board,side*4.065,.047,0);
  }
  board.userData.tiles=tiles;
  return board;
}

export function disposeObjects(...roots) {
  const geometries=new Set(),materials=new Set(),textures=new Set();
  for (const root of roots) root?.traverse(object=>{
    if (object.geometry) geometries.add(object.geometry);
    for (const material of [].concat(object.material||[])) {
      materials.add(material);
      for (const value of Object.values(material)) if (value?.isTexture) textures.add(value);
    }
  });
  textures.forEach(t=>t.dispose()); geometries.forEach(g=>g.dispose()); materials.forEach(m=>m.dispose());
}
