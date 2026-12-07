import {Chessboard as FlatBoard,BORDER_TYPE} from './vendor/cm-chessboard/src/Chessboard.js';
import {START_POSITION} from './board-position.js';
import {readBoardPreferences,saveBoardPreferences} from './board-preferences.js';
export {BORDER_TYPE};

// A presentation adapter: both renderers use the game's existing square clicks,
// FEN positions and move/check markers. No chess rules or sessions live here.
export class Chessboard {
  constructor(context,props={}) {
    this.context=context;this.fen=props.position||START_POSITION;this.orientation=props.orientation||'w';
    this.markers=[];this.request=0;
    try{this.storage=window.localStorage;}catch{}
    this.preferences=readBoardPreferences(this.storage);
    if(!document.getElementById('club-board-styles')) {
      const css=document.createElement('link');css.id='club-board-styles';css.rel='stylesheet';
      css.href=new URL('./club-board.css',import.meta.url).href;document.head.append(css);
    }
    context.classList.add('club-board');context.removeAttribute('role');
    this.toolbar=document.createElement('div');this.toolbar.className='club-board-toolbar';
    this.toolbar.setAttribute('role','group');this.toolbar.setAttribute('aria-label','Board appearance');
    const makeButton=(label,handler,title=label)=>{
      const button=document.createElement('button');button.type='button';button.textContent=label;
      button.setAttribute('aria-label',title);
      button.title=title;button.addEventListener('click',handler);this.toolbar.append(button);return button;
    };
    this.threeButton=makeButton('3D board',()=>{void this.setMode('3d');});
    this.flatButton=makeButton('2D board',()=>{void this.setMode('2d');});
    const angleLabel=document.createElement('label');angleLabel.textContent='View ';
    this.angleControl=document.createElement('select');this.angleControl.setAttribute('aria-label','3D viewing angle');
    this.angleControl.append(new Option('Angled','angled'),new Option('Overhead','overhead'));
    this.angleControl.value=this.preferences.angle;
    this.angleControl.addEventListener('change',()=>{
      this.preferences.angle=this.angleControl.value;saveBoardPreferences(this.storage,this.preferences);
      this.view?.setView(this.orientation,this.preferences.angle);
    });
    angleLabel.append(this.angleControl);this.toolbar.append(angleLabel);
    this.rotateLeft=makeButton('↶',()=>this.view?.rotate(-1),'Rotate board left');
    this.rotateRight=makeButton('↷',()=>this.view?.rotate(1),'Rotate board right');
    this.resetButton=makeButton('Reset view',()=>this.view?.resetView());
    this.note=document.createElement('span');this.note.className='club-board-note';this.note.setAttribute('role','status');
    this.toolbar.append(this.note);context.before(this.toolbar);
    this.flatHost=document.createElement('div');this.flatHost.className='club-flat-stage';
    this.sceneHost=document.createElement('div');this.sceneHost.className='club-3d-stage';this.sceneHost.hidden=true;
    context.replaceChildren(this.flatHost,this.sceneHost);
    this.flat=new FlatBoard(this.flatHost,props);
    void this.setMode(this.preferences.mode,false);
  }

  showMode(mode) {
    const is3d=mode==='3d';this.mode=mode;
    this.flatHost.hidden=is3d;this.sceneHost.hidden=!is3d;
    this.context.classList.toggle('club-board-3d',is3d);
    this.threeButton.setAttribute('aria-pressed',String(is3d));this.flatButton.setAttribute('aria-pressed',String(!is3d));
    for(const control of [this.angleControl,this.rotateLeft,this.rotateRight,this.resetButton])control.disabled=!is3d;
    this.view?.setActive(is3d);
    if(!is3d)this.flat.view.handleResize();
  }
  async setMode(mode,save=true) {
    this.preferences.mode=mode;
    if(save)saveBoardPreferences(this.storage,this.preferences);
    const request=++this.request;
    if(mode==='2d'){this.showMode('2d');this.note.textContent='';return;}
    if(this.view){this.showMode('3d');this.note.textContent='';return;}
    this.note.textContent='Loading 3D board…';
    try {
      const {Board3D}=await import('./board3d.js');
      if(this.destroyed||request!==this.request)return;
      this.view=new Board3D(this.sceneHost,{
        onSquare:button=>button?.click(),
        onUnavailable:()=>{this.showMode('2d');this.note.textContent='3D view is unavailable here. You can keep playing in 2D.';this.threeButton.disabled=true;}
      });
      this.view.setPosition(this.fen);this.view.setMarkers(this.markers);
      this.view.setView(this.orientation,this.preferences.angle);
      this.showMode('3d');this.note.textContent='';
    } catch(error) {
      if(this.destroyed||request!==this.request)return;
      this.view?.destroy();this.view=null;this.sceneHost.replaceChildren();this.showMode('2d');
      this.note.textContent='3D view could not load. You can keep playing in 2D, or tap 3D board to retry.';
      console.warn('3D board unavailable:',error.message);
    }
  }
  setPosition(fen,animated=false){this.fen=fen;this.view?.setPosition(fen);return this.flat.setPosition(fen,animated);}
  getPosition(){return this.fen.split(' ')[0];}
  getOrientation(){return this.orientation;}
  setOrientation(color,animated=false){this.orientation=color;this.view?.setView(color,this.preferences.angle);return this.flat.setOrientation(color,animated);}
  addMarker(type,square){this.markers.push({type,square});this.flat.addMarker?.(type,square);this.view?.setMarkers(this.markers);}
  removeMarkers(type,square){this.markers=this.markers.filter(m=>(type&&m.type!==type)||(square&&m.square!==square));this.flat.removeMarkers?.(type,square);this.view?.setMarkers(this.markers);}
  getMarkers(type,square){return this.markers.filter(m=>(!type||m.type===type)&&(!square||m.square===square));}
  destroy(){this.destroyed=true;++this.request;this.view?.destroy();this.flat.destroy();this.toolbar.remove();this.context.replaceChildren();this.context.classList.remove('club-board','club-board-3d');}
}
