// 逻辑状态只使用整数格点与正交矩阵；动画不改变逻辑坐标。
export const AXES = ['x', 'y', 'z'];
// 控制盘是屏幕坐标（Y 向下），正方体 Y 轴在当前相机投影下需反向映射。
export function controlTurnSign(shape,axis){return shape==='cube'&&axis==='y'?-1:1;}
export const COLORS = {red:'#ef5262',orange:'#ff9c42',white:'#f3f7f4',yellow:'#f9d64f',green:'#50d5a2',blue:'#4b96ef'};
export const COLOR_NAMES = {red:'红',orange:'橙',white:'白',yellow:'黄',green:'绿',blue:'蓝'};
export const FACES = [
  {key:'R',name:'右',normal:[1,0,0],color:'red'}, {key:'L',name:'左',normal:[-1,0,0],color:'orange'},
  {key:'U',name:'上',normal:[0,1,0],color:'white'}, {key:'D',name:'下',normal:[0,-1,0],color:'yellow'},
  {key:'F',name:'前',normal:[0,0,1],color:'green'}, {key:'B',name:'后',normal:[0,0,-1],color:'blue'}
];
export const TETRA_AXES=['u','l','r','b'];
export const TETRA_VERTICES={u:[1,1,1],l:[-1,-1,1],r:[1,-1,-1],b:[-1,1,-1]};
export const TETRA_FACES=[
  {key:'U',name:'底',opposite:'u',normal:[-1,-1,-1],color:'yellow'},
  {key:'L',name:'右',opposite:'l',normal:[1,1,-1],color:'red'},
  {key:'R',name:'左',opposite:'r',normal:[-1,1,1],color:'green'},
  {key:'B',name:'后',opposite:'b',normal:[1,-1,1],color:'blue'}
];
export const IDENTITY = [1,0,0,0,1,0,0,0,1];
export function mulVec(m,v){return [0,1,2].map(i=>m[i*3]*v[0]+m[i*3+1]*v[1]+m[i*3+2]*v[2]);}
export function mulMat(a,b){return Array.from({length:9},(_,i)=>{const r=Math.floor(i/3),c=i%3;return a[r*3]*b[c]+a[r*3+1]*b[3+c]+a[r*3+2]*b[6+c];});}
export function rotation(axis,quarter){
  if(!AXES.includes(axis)||!Number.isInteger(quarter)) throw new Error('无效旋转');
  const a=quarter*Math.PI/2,c=Math.round(Math.cos(a)),s=Math.round(Math.sin(a));
  return axis==='x'?[1,0,0,0,c,-s,0,s,c]:axis==='y'?[c,0,s,0,1,0,-s,0,c]:[c,-s,0,s,c,0,0,0,1];
}
export function tetraRotation(axis,third){
  if(!TETRA_AXES.includes(axis)||!Number.isInteger(third))throw new Error('无效四面体旋转');
  const v=TETRA_VERTICES[axis],length=Math.sqrt(3),[x,y,z]=v.map(n=>n/length),a=third*2*Math.PI/3,c=Math.cos(a),s=Math.sin(a),t=1-c;
  return [t*x*x+c,t*x*y-s*z,t*x*z+s*y,t*x*y+s*z,t*y*y+c,t*y*z-s*x,t*x*z-s*y,t*y*z+s*x,t*z*z+c].map(n=>Math.round(n));
}
export function surfaceFaces(piece){return piece.stickers.map(s=>{const normal=mulVec(piece.orientation,s.normal);const face=FACES.find(f=>f.normal.every((v,i)=>v===normal[i]));return {...s,worldNormal:normal,face:face?.key,name:face?.name};}).sort((a,b)=>FACES.findIndex(f=>f.key===a.face)-FACES.findIndex(f=>f.key===b.face));}
export function tetraSurfaceFace(piece){
  const worldNormal=mulVec(piece.orientation,piece.normal),face=TETRA_FACES.find(f=>f.normal.every((v,i)=>v===worldNormal[i]));
  return {color:piece.color,worldNormal,face:face?.key,name:face?.name};
}
function pointOnTriangle(a,b,c,i,j,n){return a.map((v,k)=>v+(b[k]-v)*i/n+(c[k]-v)*j/n);}
function makeTetraTiles(){
  const pieces=[],scale=1.12;
  for(const face of TETRA_FACES){
    const keys=TETRA_AXES.filter(key=>key!==face.opposite),[a,b,c]=keys.map(key=>TETRA_VERTICES[key].map(v=>v*scale));let index=0;
    for(let i=0;i<3;i++)for(let j=0;j<3-i;j++){
      const p0=pointOnTriangle(a,b,c,i,j,3),p1=pointOnTriangle(a,b,c,i+1,j,3),p2=pointOnTriangle(a,b,c,i,j+1,3);
      pieces.push({id:`tetra-${face.key}-${index++}`,homeVertices:[p0,p1,p2],normal:[...face.normal],color:face.color,orientation:[...IDENTITY],pos:[0,0,0]});
      if(i+j<2){const q0=pointOnTriangle(a,b,c,i+1,j,3),q1=pointOnTriangle(a,b,c,i+1,j+1,3),q2=pointOnTriangle(a,b,c,i,j+1,3);pieces.push({id:`tetra-${face.key}-${index++}`,homeVertices:[q0,q1,q2],normal:[...face.normal],color:face.color,orientation:[...IDENTITY],pos:[0,0,0]});}
    }
  }
  return pieces;
}
export class CubeModel {
  constructor(order=3,shape='cube'){
    if(!['cube','sphere','tetra'].includes(shape))throw new Error('未知形态');
    if(shape==='cube'&&(!Number.isInteger(order)||order<2||order>8))throw new Error('颗粒度必须为 2–8 的整数');
    this.shape=shape;this.order=shape==='cube'?order:2;this.pieces=[];
    if(shape==='tetra'){
      this.pieces=makeTetraTiles();
      return;
    }
    if(shape==='sphere'){
      // Marusenko 风格球体：三个互相垂直的大圆把球面分为 8 个八分体。
      // 每个八分体带三个外向色区；任一端面转动时恰好选择一个半球的 4 块。
      for(let x=0;x<2;x++)for(let y=0;y<2;y++)for(let z=0;z<2;z++){
        const pos=[x,y,z],stickers=FACES.filter(f=>{const a=f.normal.findIndex(v=>v!==0);return pos[a]===(f.normal[a]>0?1:0);}).map(f=>({...f,normal:[...f.normal]}));
        this.pieces.push({id:`sphere-${x}-${y}-${z}`,home:[...pos],pos,stickers,orientation:[...IDENTITY]});
      }
      return;
    }
    order=this.order;
    for(let x=0;x<order;x++)for(let y=0;y<order;y++)for(let z=0;z<order;z++){
      const pos=[x,y,z],stickers=FACES.filter(f=>{const a=f.normal.findIndex(v=>v!==0);return pos[a]===(f.normal[a]>0?order-1:0);}).map(f=>({...f,normal:[...f.normal]}));
      if(!stickers.length)continue;
      this.pieces.push({id:`${x}-${y}-${z}`,home:[...pos],pos,stickers,orientation:[...IDENTITY]});
    }
  }
  get step(){return this.shape==='tetra'?120:90;}
  get axes(){return this.shape==='tetra'?TETRA_AXES:AXES;}
  selected(axis,layer){
    if(!this.axes.includes(axis)||!Number.isInteger(layer)||layer<0||layer>=this.order)throw new Error('无效轴或层');
    if(this.shape==='tetra'){
      const vertex=TETRA_VERTICES[axis],cut=layer===0?1.5:-.05;
      return this.pieces.filter(p=>{const center=p.homeVertices.reduce((sum,v)=>sum.map((n,i)=>n+v[i]),[0,0,0]).map(v=>v/3),world=mulVec(p.orientation,center);return world.reduce((sum,v,i)=>sum+v*vertex[i],0)>cut;});
    }
    return this.pieces.filter(p=>p.pos[AXES.indexOf(axis)]===layer);
  }
  at(pos){return this.pieces.find(p=>p.pos.every((v,i)=>v===pos[i]));}
  turn(axis,layer,quarter){
    if(!Number.isInteger(quarter))throw new Error(`旋转角度必须为 ${this.step}° 的整数倍`);
    const selected=this.selected(axis,layer);
    if(this.shape==='tetra'){const rot=tetraRotation(axis,quarter);for(const p of selected)p.orientation=mulMat(rot,p.orientation);return;}
    const rot=rotation(axis,quarter),mid=(this.order-1)/2;
    for(const p of selected){p.pos=mulVec(rot,p.pos.map(v=>v-mid)).map(v=>Math.round(v+mid));p.orientation=mulMat(rot,p.orientation);}
  }
  geometry(piece){
    if(this.shape!=='cube')return {size:[3,3,3],center:[0,0,0]};
    const step=3/this.order,mid=(this.order-1)/2;
    const size=[step*.955,step*.955,step*.955];
    const center=piece.pos.map(v=>(v-mid)*step);
    return {size,center};
  }
  snapshot(){return this.pieces.map(p=>({id:p.id,pos:[...p.pos],orientation:[...p.orientation]}));}
}

// 相交正圆的真实交点，在任何屏幕上等比例投影。
export const RING_CENTERS={x:[300,191],y:[228,311],z:[372,311]};
export function ringRadius(layer,order){return order<=1?145:111+68*layer/(order-1);}
export function intersections(a,b,rA,rB=rA){
  const dx=b[0]-a[0],dy=b[1]-a[1],d=Math.hypot(dx,dy);
  if(!d||d>rA+rB||d<Math.abs(rA-rB))return [];
  const along=(rA*rA-rB*rB+d*d)/(2*d),height=Math.sqrt(Math.max(0,rA*rA-along*along));
  const base=[a[0]+along*dx/d,a[1]+along*dy/d];
  return [[base[0]-dy*height/d,base[1]+dx*height/d],[base[0]+dy*height/d,base[1]-dx*height/d]];
}
export function beadSlots(model){
  const slots=[];
  for(const [a,b] of [['x','y'],['x','z'],['y','z']]){
    const rest=AXES.findIndex(c=>c!==a&&c!==b);
    for(let layerA=0;layerA<model.order;layerA++)for(let layerB=0;layerB<model.order;layerB++){
      const points=intersections(RING_CENTERS[a],RING_CENTERS[b],ringRadius(layerA,model.order),ringRadius(layerB,model.order));
      points.forEach((point,branch)=>{
        const grid=[0,0,0];grid[AXES.indexOf(a)]=layerA;grid[AXES.indexOf(b)]=layerB;grid[rest]=branch?model.order-1:0;
        const piece=model.at(grid);
        slots.push({key:`${a}${layerA}-${b}${layerB}-${branch}`,axes:[a,b],layers:{[a]:layerA,[b]:layerB},branch,point,grid,piece,faces:piece?surfaceFaces(piece):[]});
      });
    }
  }
  return slots;
}
