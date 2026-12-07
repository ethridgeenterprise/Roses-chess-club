import * as T from './vendor/three/three.module.min.js';
import {parsePlacement,squarePosition,positionCamera,createPieceLibrary,createBoard,disposeObjects} from './board3d-model.js';

const names={p:'pawn',r:'rook',n:'knight',b:'bishop',q:'queen',k:'king'};

function woodTexture() {
  const canvas=document.createElement('canvas'); canvas.width=canvas.height=256;
  const ctx=canvas.getContext('2d'); ctx.fillStyle='#f3e7d6'; ctx.fillRect(0,0,256,256);
  for (let line=0;line<95;line++) {
    const y=line*2.8;
    ctx.strokeStyle=`rgba(73,42,20,${.025+(line%5)*.01})`; ctx.lineWidth=.6+(line%3)*.35;
    ctx.beginPath(); ctx.moveTo(0,y);
    for (let x=0;x<=256;x+=8) ctx.lineTo(x,y+Math.sin(x*.025+line*.73)*1.7+Math.sin(x*.08+line)*.55);
    ctx.stroke();
  }
  const texture=new T.CanvasTexture(canvas); texture.colorSpace=T.SRGBColorSpace;
  texture.anisotropy=4; return texture;
}

function coordinate(text) {
  const canvas=document.createElement('canvas'); canvas.width=canvas.height=96;
  const ctx=canvas.getContext('2d'); ctx.fillStyle='#ead5a7'; ctx.font='bold 58px Georgia';
  ctx.textAlign='center'; ctx.textBaseline='middle'; ctx.fillText(text,48,50);
  const texture=new T.CanvasTexture(canvas); texture.colorSpace=T.SRGBColorSpace;
  return new T.MeshBasicMaterial({map:texture,transparent:true,depthWrite:false,side:T.DoubleSide});
}

export class Board3D {
  constructor(host,{onSquare,onUnavailable}) {
    this.host=host; this.onSquare=onSquare; this.onUnavailable=onUnavailable;
    this.scene=new T.Scene(); this.camera=new T.OrthographicCamera(-5,5,5,-5,.1,60);
    this.renderer=new T.WebGLRenderer({alpha:true,antialias:true,powerPreference:'low-power'});
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,1.6));
    this.renderer.shadowMap.enabled=true; this.renderer.shadowMap.type=T.PCFSoftShadowMap;
    this.renderer.toneMapping=T.ACESFilmicToneMapping; this.renderer.toneMappingExposure=1.08;
    this.canvas=this.renderer.domElement; this.canvas.className='club-3d-canvas';
    this.canvas.setAttribute('aria-hidden','true');
    this.canvas.addEventListener('webglcontextlost',event=>{event.preventDefault();if(!this.destroyed)this.onUnavailable();});
    host.append(this.canvas);
    this.scene.add(new T.HemisphereLight(0xfff4de,0x35323b,1.8));
    const key=new T.DirectionalLight(0xffeed0,3.1); key.position.set(-4,10,6);
    key.castShadow=true; key.shadow.mapSize.set(1024,1024);
    Object.assign(key.shadow.camera,{left:-6,right:6,top:6,bottom:-6,near:.5,far:30});
    key.shadow.bias=-.0007; key.shadow.normalBias=.025; key.shadow.radius=3;
    this.scene.add(key);
    const fill=new T.DirectionalLight(0xd8e7ff,1.1); fill.position.set(6,6,-5); this.scene.add(fill);
    const rim=new T.DirectionalLight(0xffd898,1.25); rim.position.set(-3,5,-7); this.scene.add(rim);
    const grain=woodTexture();
    this.board=createBoard({light:grain,dark:grain,frame:grain}); this.scene.add(this.board);
    const labelGeometry=new T.PlaneGeometry(.25,.25);
    for (let i=0;i<8;i++) for (const side of [-1,1]) {
      const file=new T.Mesh(labelGeometry,coordinate('abcdefgh'[i]));
      file.rotation.x=-Math.PI/2; file.rotation.z=side===-1?Math.PI:0;
      file.position.set(i-3.5,.05,side*4.31); this.board.add(file);
      const rank=new T.Mesh(labelGeometry,coordinate(String(i+1)));
      rank.rotation.x=-Math.PI/2; rank.rotation.z=side===-1?Math.PI/2:-Math.PI/2;
      rank.position.set(side*4.31,.05,3.5-i); this.board.add(rank);
    }
    this.models=createPieceLibrary({wood:grain}); this.pieces=new T.Group(); this.scene.add(this.pieces);
    this.highlights=new T.Group(); this.scene.add(this.highlights);
    this.raycaster=new T.Raycaster(); this.markers=[]; this.rotation=0;
    this.active=false; this.orientation='w'; this.angle='angled';
    this.squareButtons=new Map();
    this.grid=document.createElement('div'); this.grid.className='club-3d-keyboard';
    this.grid.setAttribute('role','grid'); this.grid.setAttribute('aria-label','3D chessboard. Arrow keys change squares; Enter selects a square.');
    for(let rank=8;rank>=1;rank--) {
      const row=document.createElement('div'); row.setAttribute('role','row');
      for (const file of 'abcdefgh') {
        const square=file+rank,button=document.createElement('button');
        button.type='button'; button.dataset.square=square; button.tabIndex=square==='a1'?0:-1;
        button.setAttribute('role','gridcell'); button.textContent=square;
        button.addEventListener('focus',()=>{this.focused=square;this.drawMarkers();this.requestRender();});
        button.addEventListener('blur',()=>{this.focused=null;this.drawMarkers();this.requestRender();});
        button.addEventListener('keydown',event=>this.keySquare(event,square));
        this.squareButtons.set(square,button); row.append(button);
      }
      this.grid.append(row);
    }
    host.append(this.grid);
    this.canvas.addEventListener('click',event=>{
      if (!this.active) return;
      const rect=this.canvas.getBoundingClientRect();
      this.raycaster.setFromCamera(new T.Vector2((event.clientX-rect.left)/rect.width*2-1,1-(event.clientY-rect.top)/rect.height*2),this.camera);
      this.scene.updateMatrixWorld(true);
      const hits=this.raycaster.intersectObjects([...this.pieces.children,...this.board.userData.tiles],true);
      let object=hits[0]?.object;
      while(object && !object.userData.square) object=object.parent;
      if(object?.userData.square)this.onSquare(this.squareButtons.get(object.userData.square));
    });
    this.resizeObserver=new ResizeObserver(()=>this.resize()); this.resizeObserver.observe(host);
    this.visibility=()=>{if(!document.hidden)this.requestRender();};
    document.addEventListener('visibilitychange',this.visibility);
  }

  keySquare(event,square) {
    const delta={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,1],ArrowDown:[0,-1]}[event.key];
    if (!delta) return;
    event.preventDefault();
    const direction=this.orientation==='b'?-1:1;
    const file=Math.max(0,Math.min(7,square.charCodeAt(0)-97+delta[0]*direction));
    const rank=Math.max(1,Math.min(8,Number(square[1])+delta[1]*direction));
    const next=this.squareButtons.get('abcdefgh'[file]+rank);
    this.squareButtons.get(square).tabIndex=-1; next.tabIndex=0; next.focus({preventScroll:true});
  }

  setActive(active) {
    this.active=active;
    if(active)this.resize();
    else {cancelAnimationFrame(this.frame);this.frame=null;}
  }
  resize() {
    if (!this.active || this.destroyed) return;
    const width=this.host.clientWidth,height=this.host.clientHeight;
    if (!width||!height) return;
    this.renderer.setSize(width,height,false);
    positionCamera(this.camera,width/height,this.orientation,this.angle,this.rotation);
    this.requestRender();
  }
  setView(orientation,angle) {this.orientation=orientation;this.angle=angle;this.resize();}
  rotate(direction) {this.rotation+=direction*Math.PI/4;this.resize();}
  resetView() {this.rotation=0;this.resize();}
  setPosition(fen) {
    const placement=fen.split(' ')[0]; if (placement===this.placement) return;
    const position=parsePlacement(fen); this.placement=placement; this.pieces.clear();
    for (const [square,piece] of position) {
      const model=this.models[piece[0]][piece[1]].clone(true);
      model.userData.square=square; model.position.copy(squarePosition(square));
      if (piece[0]==='b') model.rotation.y=Math.PI;
      this.pieces.add(model);
    }
    for (const [square,button] of this.squareButtons) {
      const piece=position.get(square);
      button.setAttribute('aria-label',square+': '+(piece?(piece[0]==='w'?'White ':'Black ')+names[piece[1]]:'empty'));
    }
    this.requestRender();
  }
  setMarkers(markers) {this.markers=markers.slice();this.drawMarkers();this.requestRender();}
  drawMarkers() {
    disposeObjects(this.highlights); this.highlights.clear();
    const markers=this.focused?[...this.markers,{square:this.focused,type:{class:'focus'}}]:this.markers;
    const combined=new Map();
    for(const marker of markers) {
      const name=marker.type.class||'';
      const priority=name.includes('check')?4:name.includes('selected')?3:name.includes('focus')?2:1;
      if(priority>=(combined.get(marker.square)?.priority||0))combined.set(marker.square,{name,priority});
    }
    for(const [square,{name,priority}] of combined) {
      const color=priority===4?0xff3a42:priority===3?0xffe15a:priority===2?0x69d8ff:0xffce66;
      const shape=new T.Shape(); shape.moveTo(-.49,-.49);shape.lineTo(.49,-.49);shape.lineTo(.49,.49);shape.lineTo(-.49,.49);shape.closePath();
      const hole=new T.Path();hole.moveTo(-.42,-.42);hole.lineTo(-.42,.42);hole.lineTo(.42,.42);hole.lineTo(.42,-.42);hole.closePath();shape.holes.push(hole);
      const ring=new T.Mesh(new T.ShapeGeometry(shape),new T.MeshBasicMaterial({color,side:T.DoubleSide,depthWrite:false}));
      ring.rotation.x=-Math.PI/2;ring.position.copy(squarePosition(square));ring.position.y=.108;
      this.highlights.add(ring);
      if(priority===4||priority===3) {
        const fill=new T.Mesh(new T.PlaneGeometry(.96,.96),new T.MeshBasicMaterial({color,transparent:true,opacity:priority===4?.36:.16,depthWrite:false}));
        fill.rotation.x=-Math.PI/2;fill.position.copy(ring.position);fill.position.y=.105;this.highlights.add(fill);
      }
      const button=this.squareButtons.get(square);
      if(button)button.setAttribute('aria-selected',String(priority===3));
    }
    for(const [square,button] of this.squareButtons)if(!combined.has(square))button.removeAttribute('aria-selected');
  }
  requestRender() {
    if(!this.active||this.destroyed||this.frame||document.hidden)return;
    this.frame=requestAnimationFrame(()=>{this.frame=null;if(this.active&&!this.destroyed)this.renderer.render(this.scene,this.camera);});
  }
  destroy() {
    this.destroyed=true;cancelAnimationFrame(this.frame);this.resizeObserver.disconnect();
    document.removeEventListener('visibilitychange',this.visibility);
    const templates=Object.values(this.models).flatMap(pieces=>Object.values(pieces));
    this.scene.traverse(object=>{if(object.isLight)object.shadow?.dispose();});
    disposeObjects(this.scene,...templates);this.renderer.dispose();this.renderer.forceContextLoss();
    this.host.replaceChildren();
  }
}
