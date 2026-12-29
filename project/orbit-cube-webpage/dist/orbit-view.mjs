import {AXES,COLORS,COLOR_NAMES,RING_CENTERS,ringRadius,beadSlots,surfaceFaces,TETRA_AXES,TETRA_FACES,tetraSurfaceFace,mulVec,mulMat,tetraRotation} from './cube-model.mjs';
const NS='http://www.w3.org/2000/svg';
function node(tag,attrs={},text){const el=document.createElementNS(NS,tag);for(const [k,v] of Object.entries(attrs))el.setAttribute(k,String(v));if(text!==undefined)el.textContent=text;return el;}
export function slotOnRing(slot,axis,layer){return slot.axes.includes(axis)&&slot.layers[axis]===layer;}

export const SPHERE_CONTROLS=[
  {axis:'y',layer:1,face:'U',name:'上',cx:300,cy:66},
  {axis:'x',layer:1,face:'R',name:'右',cx:466,cy:250},
  {axis:'z',layer:1,face:'F',name:'前',cx:408,cy:142},
  {axis:'y',layer:0,face:'D',name:'下',cx:300,cy:434},
  {axis:'x',layer:0,face:'L',name:'左',cx:134,cy:250},
  {axis:'z',layer:0,face:'B',name:'后',cx:192,cy:358}
];
export function sphereFaceSlots(model,control){
  const ai=AXES.indexOf(control.axis),others=AXES.map((_,i)=>i).filter(i=>i!==ai),sign=control.layer?1:-1;
  const order=[[0,0],[1,0],[1,1],[0,1]],selected=model.selected(control.axis,control.layer);
  return order.map((pair,index)=>{
    const piece=selected.find(p=>p.pos[others[0]]===pair[0]&&p.pos[others[1]]===pair[1]);
    const face=piece&&surfaceFaces(piece).find(item=>item.worldNormal?.[ai]===sign);
    const angle=(-45+index*90)*Math.PI/180;
    return {key:`sphere-${control.face}-${index}`,axes:[control.axis],layers:{[control.axis]:control.layer},point:[control.cx+Math.cos(angle)*15,control.cy+Math.sin(angle)*15],grid:piece?.pos||[0,0,0],piece,faces:face?[face]:[]};
  });
}
export const TETRA_CONTROLS=[
  {axis:'u',label:'U',cx:100,cy:455},{axis:'l',label:'L',cx:235,cy:455},{axis:'r',label:'R',cx:365,cy:455},{axis:'b',label:'B',cx:500,cy:455}
];
export const TETRA_NET_FACES={
  U:[[155,30],[30,220],[280,220]],L:[[445,30],[320,220],[570,220]],R:[[155,270],[30,460],[280,460]],B:[[445,270],[320,460],[570,460]]
};
function vertexKey(vertices){return vertices.map(v=>v.map(n=>n.toFixed(4)).join(',')).sort().join('|');}
function barycentric(point,a,b,c){
  const v0=b.map((v,i)=>v-a[i]),v1=c.map((v,i)=>v-a[i]),v2=point.map((v,i)=>v-a[i]),dot=(x,y)=>x.reduce((s,v,i)=>s+v*y[i],0),d00=dot(v0,v0),d01=dot(v0,v1),d11=dot(v1,v1),d20=dot(v2,v0),d21=dot(v2,v1),den=d00*d11-d01*d01,v=(d11*d20-d01*d21)/den,w=(d00*d21-d01*d20)/den;return [1-v-w,v,w];
}
export function tetraNetSlots(model){
  const homes=new Map();
  for(const piece of model.pieces){
    const face=TETRA_FACES.find(item=>item.normal.every((v,i)=>v===piece.normal[i])),facePieces=model.pieces.filter(p=>p.normal.every((v,i)=>v===piece.normal[i])),corners=[];
    for(const p of facePieces)for(const v of p.homeVertices)if(!corners.some(c=>c.every((n,i)=>Math.abs(n-v[i])<1e-6)))corners.push(v);
    const extremes=corners.filter(v=>v.every(n=>Math.abs(n)>1));
    const center=piece.homeVertices.reduce((sum,v)=>sum.map((n,i)=>n+v[i]),[0,0,0]).map(n=>n/3),weights=barycentric(center,...extremes),target=TETRA_NET_FACES[face.key],point=target[0].map((_,i)=>weights.reduce((sum,w,j)=>sum+w*target[j][i],0));
    homes.set(vertexKey(piece.homeVertices),{point,face});
  }
  // Stable triangular rows: one, three, five slots. Every slot retains its real surface triangle.
  for(const face of TETRA_FACES){const entries=[...homes.values()].filter(h=>h.face.key===face.key).sort((a,b)=>a.point[1]-b.point[1]);let offset=0;
    for(const [row,count] of [1,3,5].entries()){const band=entries.slice(offset,offset+count).sort((a,b)=>a.point[0]-b.point[0]);band.forEach((h,i)=>{h.point=[TETRA_NET_FACES[face.key][0][0]+(i-(count-1)/2)*42,TETRA_NET_FACES[face.key][0][1]+45+row*60];});offset+=count;}
  }
  return model.pieces.map(piece=>{
    const worldVertices=piece.homeVertices.map(v=>mulVec(piece.orientation,v)),home=homes.get(vertexKey(worldVertices)),face=tetraSurfaceFace(piece),axes=TETRA_AXES.filter(axis=>axis!==TETRA_FACES.find(f=>f.key===face.face)?.opposite),layers=Object.fromEntries(axes.map(axis=>[axis,1]));
    return {key:`tetra-net-${home.face.key}-${piece.id}`,axes,layers,point:home.point,grid:[0,0,0],piece,faces:[face],netFace:home.face.key};
  });
}

// Follow actual sticker permutations; never infer a move from color or proximity.
export function tetraFlow(model,axis,layer){
  const ids=new Set(model.selected(axis,layer).map(p=>p.id)),frames=[tetraNetSlots(model)];
  for(let step=1;step<3;step++)frames.push(tetraNetSlots({pieces:model.pieces.map(p=>ids.has(p.id)?{...p,orientation:mulMat(tetraRotation(axis,step),p.orientation)}:p)}));
  return frames[0].filter(s=>ids.has(s.piece.id)).map(s=>({id:s.piece.id,points:frames.map(frame=>frame.find(t=>t.piece.id===s.piece.id).point)}));
}
export function flowPoint(flow,angle){
  const step=angle/120,index=Math.floor(step),t=step-index,a=flow.points[(index%3+3)%3],b=flow.points[((index+1)%3+3)%3];
  const control=[(a[0]+b[0])/2-(b[1]-a[1])*.16,(a[1]+b[1])/2+(b[0]-a[0])*.16];
  return a.map((v,i)=>(1-t)**2*v+2*(1-t)*t*control[i]+t*t*b[i]);
}
export function tetraChoices(model,id){
  const tip=TETRA_AXES.filter(axis=>model.selected(axis,0).some(p=>p.id===id));
  return (tip.length?tip:TETRA_AXES.filter(axis=>model.selected(axis,1).some(p=>p.id===id))).map(axis=>({axis,layer:tip.length?0:1}));
}
// Screen-space hit areas stay finger-sized even when the mobile SVG is shrunk.
export function tetraHitSlot(slots,point,scale,pointerType='touch'){
  const touch=pointerType!=='mouse';let nearest=null;
  for(const slot of slots){const distance=Math.hypot(slot.point[0]-point.x,slot.point[1]-point.y)*scale;
    const radius=touch?(slot.tip?28:18):(slot.tip?18:12);
    if(distance<=radius&&(!nearest||distance<nearest.distance))nearest={slot,distance};
  }
  return nearest?.slot||null;
}

export class OrbitView {
  constructor(svg){this.svg=svg;this.selected={axis:'z',layer:2};this.rings=[];this.groups=[];this.turn=null;this.fade=null;this.mode='cube';}
  addDefs(){
    const defs=node('defs');
    for(const [key,color] of Object.entries(COLORS)){
      const gradient=node('radialGradient',{id:`bead-${key}`,cx:'32%',cy:'28%',r:'76%'});
      gradient.append(node('stop',{offset:'0%','stop-color':'#ffffff'}),node('stop',{offset:'32%','stop-color':color}),node('stop',{offset:'100%','stop-color':color,'stop-opacity':'.72'}));defs.append(gradient);
    }
    this.svg.append(defs);
  }
  build(model,layers){
    this.model=model;this.layers=layers;this.mode=model.shape;this.svg.setAttribute('data-mode',model.shape);this.rings=[];this.groups=[];this.spherePlanes=null;this.tetraFaceNodes=null;this.finishFade();this.svg.replaceChildren();this.addDefs();
    if(model.shape==='sphere'){this.buildSphere();return;}
    if(model.shape==='tetra'){this.buildTetra();return;}
    this.buildIntersectingRings();
  }
  buildIntersectingRings(){
    this.trackRoot=node('g');this.svg.append(this.trackRoot);
    for(const axis of AXES){
      const [cx,cy]=RING_CENTERS[axis];
      for(let layer=0;layer<this.model.order;layer++){
        const r=ringRadius(layer,this.model.order),track=node('circle',{cx,cy,r,fill:'none',stroke:'#78958f','stroke-width':1.35,opacity:.42,'data-axis':axis,'data-layer':layer});
        this.trackRoot.append(track);this.rings.push({axis,layer,r,cx,cy,track});
      }
      const label=node('g',{'pointer-events':'none'});label.append(node('circle',{cx,cy,r:25,fill:'#102b2d',stroke:'#47635d','stroke-width':1}));label.append(node('text',{x:cx,y:cy+6,fill:'#d9ede1','font-size':20,'font-family':'system-ui','text-anchor':'middle'},axis.toUpperCase()));this.trackRoot.append(label);
    }
    this.beadRoot=node('g');this.svg.append(this.beadRoot);this.refreshBeads();
    for(const axis of AXES){const [cx,cy]=RING_CENTERS[axis];this.svg.append(node('circle',{cx,cy,r:25,fill:'transparent',tabindex:0,role:'slider','aria-label':`${axis.toUpperCase()} 轴，左右方向键转动所选层`,'aria-valuemin':-360,'aria-valuemax':360,'aria-valuenow':0,'data-keyboard-axis':axis}));}
    this.select(this.selected.axis,Math.min(this.selected.layer,this.model.order-1));
  }
  buildSphere(){
    const map={x:'#ef7f6d',y:'#f4d877',z:'#65d7b3'};this.trackRoot=node('g');this.svg.append(this.trackRoot);
    this.trackRoot.append(node('circle',{cx:300,cy:250,r:184,fill:'#0d2427',stroke:'#6c8d86','stroke-width':2,opacity:.86}));
    const planes=[{axis:'x',rx:58,ry:184,rotate:0},{axis:'y',rx:184,ry:58,rotate:0},{axis:'z',rx:72,ry:184,rotate:-45}];
    for(const plane of planes){const ellipse=node('ellipse',{cx:300,cy:250,rx:plane.rx,ry:plane.ry,fill:'none',stroke:map[plane.axis],'stroke-width':2,opacity:.45,transform:`rotate(${plane.rotate} 300 250)`,'stroke-dasharray':'4 7'});this.trackRoot.append(ellipse);plane.ellipse=ellipse;}
    this.spherePlanes=planes;this.beadRoot=node('g');this.svg.append(this.beadRoot);
    for(const control of SPHERE_CONTROLS){
      const track=node('circle',{cx:control.cx,cy:control.cy,r:31,fill:'#112c2f',stroke:'#78958f','stroke-width':2,opacity:.92,'data-axis':control.axis,'data-layer':control.layer,tabindex:0,role:'slider','aria-label':`${control.face} ${control.name}端面，左右方向键旋转对应半球`,'aria-valuemin':-360,'aria-valuemax':360,'aria-valuenow':0,'data-keyboard-axis':control.axis,'data-keyboard-layer':control.layer});
      this.trackRoot.append(track);this.trackRoot.append(node('text',{x:control.cx,y:control.cy+5,fill:'#d9ede1','font-size':12,'font-weight':700,'font-family':'system-ui','text-anchor':'middle','pointer-events':'none'},control.face));
      this.rings.push({...control,r:31,track});
    }
    this.refreshSphereFaces();this.select('z',1);
  }
  buildTetra(){
    this.trackRoot=node('g');this.svg.append(this.trackRoot);
    this.tetraFaceNodes=[];
    for(const face of TETRA_FACES){
      const points=TETRA_NET_FACES[face.key],polygon=node('polygon',{points:points.map(p=>p.join(',')).join(' '),fill:COLORS[face.color],'fill-opacity':.055,stroke:COLORS[face.color],'stroke-width':2.2,opacity:.62,'stroke-linejoin':'round','data-net-face':face.key});
      this.trackRoot.append(polygon,node('text',{x:points[0][0],y:points[1][1]+25,fill:'#b5cec7','font-size':26,'font-family':'system-ui','text-anchor':'middle','pointer-events':'none'},`${face.name}面`));this.tetraFaceNodes.push({face,polygon});
    }
    this.beadRoot=node('g');this.svg.append(this.beadRoot);
    this.flowRoot=node('g',{'pointer-events':'none'});this.svg.insertBefore(this.flowRoot,this.beadRoot);
    this.refreshTetraFaces();this.select('u',1);
  }
  refreshBeads(){
    this.beadRoot.replaceChildren();this.groups=[];
    for(const slot of beadSlots(this.model)){
      const [x,y]=slot.point,group=node('g',{'data-bead':slot.key,'data-piece':slot.piece?.id||'',transform:`translate(${x} ${y})`});
      const radius=this.model.order>5?4.8:6.5,rest=AXES.findIndex(axis=>!slot.axes.includes(axis)),sign=slot.branch?1:-1;
      const face=slot.faces.find(item=>item.worldNormal?.[rest]===sign)||slot.faces.find(item=>item.worldNormal?.[rest])||slot.faces[0];
      const bead=node('circle',{r:face?radius:4,fill:face?`url(#bead-${face.color})`:'#31514d',stroke:'#10282a','stroke-width':1.5});
      if(face)bead.append(node('title',{},`${slot.piece.id} · ${face.name}面：${COLOR_NAMES[face.color]}`));group.append(bead,node('circle',{r:18,fill:'transparent','data-bead':slot.key}));
      group.append(node('title',{},`${slot.axes[0].toUpperCase()}${slot.layers[slot.axes[0]]+1} / ${slot.axes[1].toUpperCase()}${slot.layers[slot.axes[1]]+1} 交点；${face?face.name+'面'+COLOR_NAMES[face.color]:'空位'}`));
      this.beadRoot.append(group);this.groups.push({...slot,faces:face?[face]:[],group});
    }
  }
  refreshSphereFaces(){
    this.beadRoot.replaceChildren();this.groups=[];
    for(const control of SPHERE_CONTROLS)for(const slot of sphereFaceSlots(this.model,control)){
      const [x,y]=slot.point,face=slot.faces[0],group=node('g',{'data-bead':slot.key,'data-piece':slot.piece?.id||'',transform:`translate(${x} ${y})`});
      const bead=node('circle',{r:7.2,fill:face?`url(#bead-${face.color})`:'#31514d',stroke:'#0b2022','stroke-width':1.5});
      group.append(bead,node('circle',{r:13,fill:'transparent','data-bead':slot.key}),node('title',{},`${control.face} 端面 · ${face?COLOR_NAMES[face.color]:'空位'}`));
      this.beadRoot.append(group);this.groups.push({...slot,control,group});
    }
  }
  refreshTetraFaces(){
    this.beadRoot.replaceChildren();this.groups=[];
    for(const slot of tetraNetSlots(this.model)){
      const [x,y]=slot.point,face=slot.faces[0],group=node('g',{'data-bead':slot.key,'data-piece':slot.piece?.id||'',transform:`translate(${x} ${y})`});
      const choice=tetraChoices(this.model,slot.piece.id)[0],tip=choice.layer===0;
      group.setAttribute('tabindex',0);group.setAttribute('role','slider');group.setAttribute('data-keyboard-axis',choice.axis);group.setAttribute('data-keyboard-layer',choice.layer);group.setAttribute('aria-label',`${face.name}面${COLOR_NAMES[face.color]}，${tip?'小顶角':'主层'}；拖动或左右方向键旋转`);group.setAttribute('aria-valuemin',-120);group.setAttribute('aria-valuemax',120);group.setAttribute('aria-valuenow',0);
      const bead=node('circle',{r:10,fill:face?`url(#bead-${face.color})`:'#31514d',stroke:tip?'#d9ede1':'#0b2022','stroke-width':tip?2:1.4});
      group.append(bead,node('circle',{r:21,fill:'transparent','data-bead':slot.key}),node('title',{},`${face.name}面 · ${COLOR_NAMES[face.color]} · ${tip?'描边角点：转小顶角':'拖动转主层'}`));
      this.beadRoot.append(group);this.groups.push({...slot,tip,group});
    }
  }
  select(axis,layer){
    this.selected={axis,layer};
    for(const r of this.rings){const selected=r.axis===axis&&r.layer===layer;r.track.setAttribute('stroke',selected?'#ffd07a':'#88a39b');r.track.setAttribute('opacity',selected?'1':'.62');r.track.setAttribute('stroke-width',selected?'3.5':'2');}
    if(this.spherePlanes)for(const p of this.spherePlanes)p.ellipse.setAttribute('opacity',p.axis===axis?'.92':'.28');
    if(this.tetraFaceNodes)for(const item of this.tetraFaceNodes){item.polygon.setAttribute('opacity','.62');item.polygon.setAttribute('stroke','#6e9690');}
  }
  point(event){const point=this.svg.createSVGPoint();point.x=event.clientX;point.y=event.clientY;return point.matrixTransform(this.svg.getScreenCTM().inverse());}
  hitTetra(point,pointerType){const m=this.svg.getScreenCTM();return tetraHitSlot(this.groups,point,Math.hypot(m.a,m.b),pointerType);}
  hit(point){
    const scale=this.svg.getBoundingClientRect().width/600;let nearest=null;
    for(const ring of this.rings){const radial=Math.hypot(point.x-ring.cx,point.y-ring.cy),distance=Math.abs(radial-ring.r),inside=radial<=ring.r+8,score=(this.mode==='sphere'&&inside?distance*.25:distance)-(ring.axis===this.selected.axis&&ring.layer===this.selected.layer?1.8:0);if(!nearest||score<nearest.score)nearest={...ring,score,distance,inside};}
    const limit=this.mode==='sphere'?38:Math.max(14,16/scale);return nearest&&(nearest.distance<limit||(this.mode==='sphere'&&nearest.inside))?nearest:null;
  }
  center(axis,layer){const ring=this.rings.find(r=>r.axis===axis&&r.layer===layer);return ring?[ring.cx,ring.cy]:RING_CENTERS[axis]||[300,250];}
  angle(point,axis,layer=this.selected.layer){const [cx,cy]=this.center(axis,layer);return Math.atan2(point.y-cy,point.x-cx)*180/Math.PI;}
  begin(axis,layer){
    this.finishFade();this.turn={axis,layer};this.select(axis,layer);this.svg.classList.add('dragging');
    const selectedIds=this.mode==='tetra'?new Set(this.model.selected(axis,layer).map(piece=>piece.id)):null;
    for(const item of this.groups)item.moving=this.mode==='cube'?slotOnRing(item,axis,layer):this.mode==='tetra'?selectedIds.has(item.piece?.id):(item.control.axis===axis&&item.control.layer===layer);
    if(this.mode==='tetra')this.previewTetra(axis,layer);
  }
  previewTetra(axis,layer){
    this.flows=tetraFlow(this.model,axis,layer);this.flowRoot.replaceChildren();
    const ids=new Set(this.flows.map(f=>f.id));
    for(const item of this.groups){item.group.setAttribute('opacity',ids.has(item.piece.id)?1:.3);item.group.firstChild.setAttribute('stroke',ids.has(item.piece.id)?'#ffd07a':'#658d86');}
    for(const flow of this.flows){const [a,b]=flow.points,mid=[(a[0]+b[0])/2-(b[1]-a[1])*.16,(a[1]+b[1])/2+(b[0]-a[0])*.16];this.flowRoot.append(node('path',{d:`M ${a} Q ${mid} ${b}`,fill:'none',stroke:'#ffd07a','stroke-width':1.6,opacity:.42,'stroke-dasharray':'5 6'}));}
    return [...ids];
  }
  clearTetraPreview(){if(this.mode!=='tetra')return;this.flowRoot.replaceChildren();this.refreshTetraFaces();}
  tetraGesture(id,dx,dy){
    let best=null;
    for(const choice of tetraChoices(this.model,id)){const flow=tetraFlow(this.model,choice.axis,choice.layer).find(f=>f.id===id);
      for(const sign of [-1,1]){const start=flowPoint(flow,0),next=flowPoint(flow,sign*2),v=next.map((n,i)=>n-start[i]),length=Math.hypot(...v),direction=v.map(n=>n/length),score=direction[0]*dx+direction[1]*dy;if(!best||score>best.score)best={...choice,sign,direction,score};}
    }return best;
  }
  setAngle(angle){
    if(this.mode==='tetra'&&this.turn){for(const flow of this.flows){const p=flowPoint(flow,angle),item=this.groups.find(g=>g.piece.id===flow.id);item.group.setAttribute('transform',`translate(${p[0]} ${p[1]})`);}return;}
    if(!this.turn)return;const {axis,layer}=this.turn,[cx,cy]=this.center(axis,layer),rad=angle*Math.PI/180,c=Math.cos(rad),s=Math.sin(rad);
    for(const item of this.groups){if(!item.moving)continue;const dx=item.point[0]-cx,dy=item.point[1]-cy;item.group.setAttribute('transform',`translate(${cx+dx*c-dy*s} ${cy+dx*s+dy*c})`);item.group.setAttribute('opacity',.96);}
    const focus=this.svg.querySelector(`[data-keyboard-axis="${axis}"][data-keyboard-layer="${layer}"]`)||this.svg.querySelector(`[data-keyboard-axis="${axis}"]`);focus?.setAttribute('aria-valuenow',Math.round(angle));
  }
  commit(angle,time){
    if(!this.turn)return;
    if(this.mode==='tetra'){this.turn=null;this.svg.classList.remove('dragging');this.clearTetraPreview();return;}
    const old=this.beadRoot;old.setAttribute('pointer-events','none');this.beadRoot=node('g',{opacity:0});this.svg.append(this.beadRoot);
    if(this.mode==='sphere')this.refreshSphereFaces();else if(this.mode==='tetra')this.refreshTetraFaces();else this.refreshBeads();this.fade={old,start:time};this.turn=null;this.svg.classList.remove('dragging');
  }
  finishFade(){if(this.fade){this.fade.old.remove();this.fade=null;}this.beadRoot?.setAttribute('opacity',1);}
  tick(time){if(this.fade){const t=Math.min(1,(time-this.fade.start)/180);this.fade.old.setAttribute('opacity',1-t);this.beadRoot.setAttribute('opacity',t);if(t===1)this.finishFade();}}
  inspect(key){return this.groups.find(s=>s.key===key);}
}
