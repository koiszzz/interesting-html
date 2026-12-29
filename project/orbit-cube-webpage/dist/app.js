import {CubeModel,AXES,TETRA_AXES,COLORS,COLOR_NAMES,controlTurnSign} from './cube-model.mjs';
import {CubeView} from './cube-view.mjs';
import {OrbitView,tetraChoices} from './orbit-view.mjs';

const $=id=>document.getElementById(id);
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const state={model:new CubeModel(3,'cube'),layers:{x:2,y:2,z:2,u:1,l:1,r:1,b:1},axis:'z',turn:null,drag:null,sequence:false,history:[],logStart:0,sound:false,contextLost:false,lastCubeOrder:3};
const orbit=new OrbitView($('orbits'));
let cube;
try{cube=new CubeView($('cubeCanvas'),$('cubeViewport'));}
catch(error){$('loading').hidden=true;$('renderError').hidden=false;$('renderError').textContent='此浏览器未能开启 WebGL。请用支持硬件加速的新版浏览器打开，再尝试载入。';throw error;}
cube.setModel(state.model);orbit.build(state.model,state.layers);$('loading').hidden=true;
const names={cube:'标准正方体',sphere:'圆形球体',tetra:'四面体'};
const notes={cube:'标准正方体，长宽高相等；六个面和每颗贴片均为正方形。',sphere:'固定 2 × 2 × 2 球形拓扑：三组垂直大圆、八个球面块、六个圆形端面。',tetra:'每组三角形的 9 个点就是一个面。描边角点转小顶角，其余点转主层；沿亮起的路线拖动。'};
const sphereFaces={x:['L','R'],y:['D','U'],z:['B','F']};
function activeFace(axis=state.axis,layer=state.layers[axis]){return sphereFaces[axis]?.[layer]||axis.toUpperCase();}
function activeAxes(){return state.model.axes;}
function tetraTurnLabel(axis=state.axis,layer=state.layers[axis]){return `${axis.toUpperCase()} · ${layer===0?'小顶角':'主层'}`;}

// 页面上的珠子、轨道和 Three.js 网格共享同一个角度，统一逐帧驱动。
function locked(){return Boolean(state.turn||state.drag||state.sequence||state.contextLost);}
function syncControls(){
  const n=state.model.order,busy=locked();
  for(const id of ['order','shuffle','reset'])$(id).disabled=busy;
  document.querySelectorAll('[data-shape]').forEach(el=>{el.disabled=busy;const selected=el.dataset.shape===state.model.shape;el.classList.toggle('selected',selected);el.setAttribute('aria-checked',selected);});
  $('undo').disabled=busy||!state.history.length;
  document.querySelectorAll('[data-order],.layer-range').forEach(el=>el.disabled=busy);
  const cubeMode=state.model.shape==='cube',displayOrder=cubeMode?n:state.lastCubeOrder;
  $('cubeGranularity').hidden=!cubeMode;$('order').value=displayOrder;$('orderLabel').textContent=`${displayOrder} × ${displayOrder}`;
  $('cubeName').textContent=cubeMode?`${names.cube} · 每面 ${n} × ${n}`:state.model.shape==='sphere'?`${names.sphere} · 固定 2 × 2 × 2`:`Pyraminx · 四顶点轴`;
  $('shapeNote').textContent=notes[state.model.shape];$('snapLabel').textContent=`${state.model.step}° 吸附`;
  $('layerTitle').textContent=cubeMode?'旋转层':'旋转方式';
  $('orbitHint').textContent=cubeMode?'拖动一条圆环，只带动环上的交点':state.model.shape==='sphere'?'拖动六个圆形端面之一，转动对应半球':'按住色点看路线 · 沿线拖动 · 松手吸附';
  $('beadNote').textContent=cubeMode?'每个交点只显示该方块在第三轴方向的一个代表面色；转动后同步更新。':state.model.shape==='sphere'?'六个端面各有四个单色分区；一次只移动所选端面的四个分区。':'每面按 1、3、5 排列，共 9 点。描边角点带动 3 个贴片，其余点带动 12 个。点的颜色随贴片移动；一个三角面全同色时，这个面完成。';
  $('moveCount').textContent=`${state.history.length} 步`;
  document.querySelectorAll('[data-order]').forEach(el=>{const selected=+el.dataset.order===displayOrder;el.classList.toggle('selected',selected);el.setAttribute('aria-pressed',selected);});
  for(const axis of AXES){const slider=$(`layer-${axis}`);if(slider){slider.value=state.layers[axis]+1;$(`layer-${axis}-out`).textContent=`${state.layers[axis]+1}/${n}`;slider.parentElement.classList.toggle('selected',state.axis===axis);}}
  $('currentTurn').textContent=cubeMode?`${state.axis.toUpperCase()} · 第 ${state.layers[state.axis]+1} 层`:state.model.shape==='sphere'?`${activeFace()} 面 · 半球`:tetraTurnLabel();
}
function buildLayerControls(){
  $('layerControls').replaceChildren();
  if(state.model.shape!=='cube'){
    const message=document.createElement('p');message.className='whole-object-note';message.textContent=state.model.shape==='sphere'?'U / D、L / R、F / B 六个圆形端面对应三个轴的正负半球；直接沿端面圆周拖动，松手吸附到 90°。':'直接按住一个点查看路线，朝目标面拖动。白色描边角点只转小顶角；其余点按拖动方向选择主层。拖过半程松手完成 120°，短拖回弹。键盘可聚焦色点，用左右键转动。';$('layerControls').append(message);return;
  }
  for(const axis of AXES){const row=document.createElement('div');row.className='layer-row';
    row.innerHTML=`<label for="layer-${axis}" class="axis-label">${axis.toUpperCase()}</label><input id="layer-${axis}" class="layer-range" type="range" min="1" max="${state.model.order}" value="${state.layers[axis]+1}" aria-label="${axis.toUpperCase()} 轴旋转层"><output id="layer-${axis}-out"></output>`;
    row.querySelector('input').addEventListener('input',e=>{if(locked())return;select(axis,+e.target.value-1);});$('layerControls').append(row);
  }
}
function select(axis,layer){state.axis=axis;state.layers[axis]=layer;orbit.select(axis,layer);syncControls();readAngle(0);}
function readAngle(angle){$('angleReadout').textContent=state.model.shape==='cube'?`${state.axis.toUpperCase()} 轴 · 第 ${state.layers[state.axis]+1} 层 · ${Math.round(angle)}°`:state.model.shape==='sphere'?`${activeFace()} 面 · 半球 · ${Math.round(angle)}°`:`${tetraTurnLabel()} · ${Math.round(angle)}°`;}
function renderLog(){
  const log=$('moveLog'),moves=state.history.slice(state.logStart).slice(-30);log.replaceChildren();
  if(!moves.length){log.textContent=state.model.shape==='tetra'?'按住色点，沿路线拖动。':'拖动圆环开始探索。';return;}
  for(const move of moves){const el=document.createElement('span');el.className='move-chip';const degrees=move.quarter*move.step;el.textContent=state.model.shape==='cube'?`${move.axis.toUpperCase()}${move.layer+1} ${degrees}°`:state.model.shape==='sphere'?`${activeFace(move.axis,move.layer)} ${degrees}°`:`${move.axis.toUpperCase()}${move.layer===0?'′':''} ${degrees}°`;log.append(el);}
}
let toastTimer;
function toast(message){$('toast').textContent=message;$('toast').hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('toast').hidden=true,2600);}
let audioContext;
function playTick(){if(!state.sound)return;try{audioContext||=new(window.AudioContext||window.webkitAudioContext)();if(audioContext.state==='suspended')void audioContext.resume();const oscillator=audioContext.createOscillator(),gain=audioContext.createGain();oscillator.frequency.setValueAtTime(650,audioContext.currentTime);oscillator.frequency.exponentialRampToValueAtTime(290,audioContext.currentTime+.05);gain.gain.setValueAtTime(.035,audioContext.currentTime);gain.gain.exponentialRampToValueAtTime(.001,audioContext.currentTime+.065);oscillator.connect(gain);gain.connect(audioContext.destination);oscillator.start();oscillator.stop(audioContext.currentTime+.07);}catch{state.sound=false;}}
function beginTurn(axis,layer){
  if(state.turn)throw new Error('等待当前转动完成');
  state.model.selected(axis,layer);select(axis,layer);
  state.turn={axis,layer,angle:0,animation:null};cube.beginTurn(axis,layer);orbit.begin(axis,layer);if(state.model.shape==='tetra')cube.highlightPieces(state.model.selected(axis,layer).map(p=>p.id));syncControls();
}
function setAngle(angle){if(!state.turn)return;state.turn.angle=angle;cube.setTurnAngle(angle*controlTurnSign(state.model.shape,state.turn.axis));orbit.setAngle(angle);readAngle(angle);}
function settle(target,{record=true,duration}={}){
  if(!state.turn)return Promise.resolve(false);
  const turn=state.turn;
  const step=state.model.step;if(Math.abs(target/step-Math.round(target/step))>1e-6)throw new Error('目标角度不合法');
  return new Promise(resolve=>{
    turn.animation={from:turn.angle,to:target,start:performance.now(),duration:duration??clamp(160+Math.abs(target-turn.angle)*1.4,180,410),record,resolve};
  });
}
function finishTurn(time){
  const turn=state.turn,animation=turn.animation,step=state.model.step,quarter=Math.round(animation.to/step);
  state.model.turn(turn.axis,turn.layer,quarter*controlTurnSign(state.model.shape,turn.axis));cube.commitTurn();orbit.commit(animation.to,time);
  if(quarter&&animation.record)state.history.push({axis:turn.axis,layer:turn.layer,quarter,step});
  state.turn=null;cube.highlightPieces([]);syncControls();renderLog();if(quarter)playTick();animation.resolve(Boolean(quarter));
}
function frame(time){
  if(state.turn?.animation){const a=state.turn.animation,t=clamp((time-a.start)/a.duration,0,1),ease=t*t*(3-2*t);setAngle(a.from+(a.to-a.from)*ease);if(t===1)finishTurn(time);}
  orbit.tick(time);cube.tick(time);requestAnimationFrame(frame);
}
async function move(axis,layer,quarter,{record=true,duration}={}){beginTurn(axis,layer);return settle(quarter*state.model.step,{record,duration});}

// 环线命中按到正圆边缘的距离计算。交叠的透明区域不再挡住后面的圆环。
const svg=$('orbits');
svg.addEventListener('pointerdown',e=>{
  if(locked()||e.button>0)return;
  const point=orbit.point(e),tetraSlot=state.model.shape==='tetra'?orbit.hitTetra(point,e.pointerType):null,hit=orbit.hit(point),beadKey=state.model.shape==='tetra'?tetraSlot?.key:e.target.closest('[data-bead]')?.getAttribute('data-bead');
  if(!hit&&!beadKey)return;
  const slot=beadKey?orbit.inspect(beadKey):null;
  if(state.model.shape==='tetra'){
    if(!slot)return;const choices=tetraChoices(state.model,slot.piece.id),choice=choices.find(c=>c.axis===state.axis)||choices[0];
    select(choice.axis,choice.layer);cube.highlightPieces(orbit.previewTetra(choice.axis,choice.layer));
    state.drag={id:e.pointerId,tetra:true,pieceId:slot.piece.id,origin:point,start:{x:e.clientX,y:e.clientY},total:0,moved:false,beadKey};
    svg.setPointerCapture(e.pointerId);syncControls();e.preventDefault();return;
  }
  const axis=hit?.axis||(slot.axes.includes(state.axis)?state.axis:slot.axes[0]),layer=hit?.layer??slot.layers[axis];
  select(axis,layer);state.drag={id:e.pointerId,axis,layer,start:{x:e.clientX,y:e.clientY},lastAngle:orbit.angle(point,axis,layer),total:0,moved:false,beadKey};
  svg.setPointerCapture(e.pointerId);syncControls();e.preventDefault();
});
svg.addEventListener('pointermove',e=>{
  const drag=state.drag;if(!drag||e.pointerId!==drag.id||state.turn?.animation)return;
  if(drag.tetra){
    const point=orbit.point(e),dx=point.x-drag.origin.x,dy=point.y-drag.origin.y;
    if(!drag.moved&&Math.hypot(e.clientX-drag.start.x,e.clientY-drag.start.y)<6)return;
    if(!drag.moved){Object.assign(drag,orbit.tetraGesture(drag.pieceId,dx,dy));drag.moved=true;beginTurn(drag.axis,drag.layer);}
    const progress=Math.max(0,dx*drag.direction[0]+dy*drag.direction[1]);drag.total=drag.sign*clamp(progress/150,0,1)*120;setAngle(drag.total);e.preventDefault();return;
  }
  const point=orbit.point(e),angle=orbit.angle(point,drag.axis,drag.layer);
  if(!drag.moved&&Math.hypot(e.clientX-drag.start.x,e.clientY-drag.start.y)<4)return;
  if(!drag.moved){drag.moved=true;beginTurn(drag.axis,drag.layer);}
  const delta=Math.atan2(Math.sin((angle-drag.lastAngle)*Math.PI/180),Math.cos((angle-drag.lastAngle)*Math.PI/180))*180/Math.PI;
  drag.lastAngle=angle;drag.total=clamp(drag.total+delta,-720,720);setAngle(drag.total);e.preventDefault();
});
function inspectBead(key){const slot=orbit.inspect(key);if(!slot?.piece)return;cube.showHighlight(slot.piece.id);
  const detail=$('beadDetail');detail.replaceChildren();const title=document.createElement('div');title.textContent=state.model.shape==='cube'?`方块坐标 ${slot.grid.map(v=>v+1).join(' / ')} · ${slot.axes.join('/').toUpperCase()} 交点`:state.model.shape==='tetra'?`${tetraTurnLabel(slot.axes[0],slot.layers[slot.axes[0]])} · 表面贴片`:`${names[state.model.shape]} · ${slot.axes.join('/').toUpperCase()} 轴交点`;detail.append(title);
  for(const face of slot.faces){const label=document.createElement('span');label.style.marginRight='10px';const dot=document.createElement('i');dot.className='detail-dot';dot.style.background=COLORS[face.color];label.append(dot,document.createTextNode(` ${face.name}面${COLOR_NAMES[face.color]}`));detail.append(label);}
}
function releaseRing(e,cancel=false){const drag=state.drag;if(!drag||e.pointerId!==drag.id)return;state.drag=null;
  if(svg.hasPointerCapture(e.pointerId))svg.releasePointerCapture(e.pointerId);
  if(state.turn&&!state.turn.animation){const step=state.model.step,target=cancel?0:Math.round(drag.total/step)*step;void settle(target);}
  else if(drag.tetra){orbit.clearTetraPreview();cube.highlightPieces([]);}
  else if(!cancel&&drag.beadKey)inspectBead(drag.beadKey);
  syncControls();
}
svg.addEventListener('pointerup',e=>releaseRing(e));svg.addEventListener('pointercancel',e=>releaseRing(e,true));svg.addEventListener('lostpointercapture',e=>{if(state.drag)releaseRing(e,true);});
svg.addEventListener('keydown',e=>{const axis=e.target.dataset.keyboardAxis,layer=e.target.dataset.keyboardLayer===undefined?state.layers[axis]:+e.target.dataset.keyboardLayer;if(axis&&['ArrowLeft','ArrowRight'].includes(e.key)&&!locked()){e.preventDefault();void move(axis,layer,e.key==='ArrowRight'?1:-1);}});
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&state.drag)releaseRing({pointerId:state.drag.id},true);});

// 下方手势只改变相机，不拉伸几何；捏合改变正交相机 zoom。
const touches=new Map();let cameraGesture;
const canvas=$('cubeCanvas');
function touchBase(){const points=[...touches.values()];cameraGesture={points:points.map(p=>({...p})),azimuth:cube.azimuth,elevation:cube.elevation,zoom:cube.zoom,distance:points.length>=2?Math.hypot(points[1].x-points[0].x,points[1].y-points[0].y):0};}
canvas.addEventListener('pointerdown',e=>{if(e.button>0)return;touches.set(e.pointerId,{x:e.clientX,y:e.clientY});canvas.setPointerCapture(e.pointerId);cube.cameraMotion=null;touchBase();});
canvas.addEventListener('pointermove',e=>{if(!touches.has(e.pointerId))return;touches.set(e.pointerId,{x:e.clientX,y:e.clientY});const points=[...touches.values()];
  if(points.length===1){cube.azimuth=cameraGesture.azimuth-(points[0].x-cameraGesture.points[0].x)*.009;cube.elevation=clamp(cameraGesture.elevation+(points[0].y-cameraGesture.points[0].y)*.009,-Math.PI/2+.001,Math.PI/2-.001);}
  else if(cameraGesture.distance>0){const distance=Math.hypot(points[1].x-points[0].x,points[1].y-points[0].y);cube.zoom=clamp(cameraGesture.zoom*distance/cameraGesture.distance,.65,1.3);}
  cube.updateCamera();document.querySelectorAll('[data-view]').forEach(b=>{b.classList.remove('selected');b.setAttribute('aria-pressed','false');});e.preventDefault();
});
for(const event of ['pointerup','pointercancel','lostpointercapture'])canvas.addEventListener(event,e=>{touches.delete(e.pointerId);touchBase();});
canvas.addEventListener('wheel',e=>{e.preventDefault();cube.zoom=clamp(cube.zoom*Math.exp(-e.deltaY*.001),.65,1.3);cube.updateCamera();},{passive:false});
canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();state.contextLost=true;syncControls();$('renderError').hidden=false;$('renderError').textContent='图形上下文暂时中断，请刷新页面恢复三维视图。';});
document.querySelectorAll('[data-view]').forEach(b=>b.addEventListener('click',()=>{cube.setView(b.dataset.view,performance.now());document.querySelectorAll('[data-view]').forEach(el=>{el.classList.toggle('selected',el===b);el.setAttribute('aria-pressed',el===b);});}));

function configure(order,shape){
  if(locked())throw new Error('请等待本次转动结束');
  if(shape==='cube')state.lastCubeOrder=order;
  const model=new CubeModel(order,shape);state.model=model;state.layers=Object.fromEntries(model.axes.map(axis=>[axis,model.order-1]));state.history=[];state.logStart=0;
  const defaultAxis=shape==='tetra'?'u':'z';cube.setModel(model);orbit.build(model,state.layers);buildLayerControls();select(defaultAxis,model.order-1);syncControls();renderLog();$('beadDetail').textContent=shape==='cube'?'选择一个交点，查看对应方块。':shape==='sphere'?'选择端面上的一个色点，查看对应球面块。':'按住面群里的色点，上下同时高亮对应贴片。';
}
document.querySelectorAll('[data-order]').forEach(b=>b.addEventListener('click',()=>{configure(+b.dataset.order,state.model.shape);if(mobileLayout.matches)closeSheets();}));
$('order').addEventListener('change',e=>{const n=Number(e.target.value);try{configure(n,state.model.shape);if(mobileLayout.matches)closeSheets();}catch(error){e.target.value=state.lastCubeOrder;toast(error.message);}});
document.querySelectorAll('[data-shape]').forEach(b=>b.addEventListener('click',()=>{try{configure(state.lastCubeOrder,b.dataset.shape);if(mobileLayout.matches)closeSheets();}catch(error){syncControls();toast(error.message);}}));
$('shuffle').addEventListener('click',async()=>{
  if(locked())return;if(mobileLayout.matches)closeSheets();state.sequence=true;syncControls();
  try{let last='',axes=activeAxes();for(let i=0;i<12;i++){let axis=axes[Math.floor(Math.random()*axes.length)];if(axis===last)axis=axes[(axes.indexOf(axis)+1)%axes.length];last=axis;const layer=Math.floor(Math.random()*state.model.order),q=Math.random()<.5?-1:1;await move(axis,layer,q,{duration:230});}}
  finally{state.sequence=false;syncControls();}toast('已完成 12 步动画打乱');
});
$('undo').addEventListener('click',async()=>{if(locked()||!state.history.length)return;if(mobileLayout.matches)closeSheets();state.sequence=true;const last=state.history[state.history.length-1];syncControls();try{await move(last.axis,last.layer,-last.quarter,{record:false});state.history.pop();state.logStart=Math.min(state.logStart,state.history.length);renderLog();}finally{state.sequence=false;syncControls();}});
$('reset').addEventListener('click',async()=>{
  if(locked())return;if(mobileLayout.matches)closeSheets();state.sequence=true;syncControls();
  try{while(state.history.length){const last=state.history[state.history.length-1];await move(last.axis,last.layer,-last.quarter,{record:false,duration:140});state.history.pop();}state.logStart=0;renderLog();}
  finally{state.sequence=false;syncControls();}toast('已沿原步骤反向复原');
});
$('clearHistory').addEventListener('click',()=>{state.logStart=state.history.length;renderLog();});
$('sound').addEventListener('click',()=>{state.sound=!state.sound;$('sound').setAttribute('aria-pressed',state.sound);$('sound').textContent=`音效：${state.sound?'开':'关'}`;if(state.sound)playTick();});
const mobileLayout=window.matchMedia('(max-width: 850px)');
function closeSheets(){
  $('settingsPanel').classList.remove('open');$('settingsPanel').setAttribute('aria-hidden',mobileLayout.matches?'true':'false');$('settingsPanel').inert=mobileLayout.matches;$('settingsToggle').setAttribute('aria-expanded','false');
  $('help').classList.remove('open');$('help').hidden=true;$('helpButton').setAttribute('aria-expanded','false');$('sheetBackdrop').hidden=true;document.body.classList.remove('sheet-open');
}
function openMobileSheet(kind){
  closeSheets();const panel=kind==='settings'?$('settingsPanel'):$('help');
  if(kind==='settings'){$('settingsPanel').classList.add('open');$('settingsPanel').setAttribute('aria-hidden','false');$('settingsPanel').inert=false;$('settingsToggle').setAttribute('aria-expanded','true');}
  else{panel.hidden=false;panel.classList.add('open');$('helpButton').setAttribute('aria-expanded','true');}
  $('sheetBackdrop').hidden=false;document.body.classList.add('sheet-open');
}
$('settingsToggle').addEventListener('click',()=>openMobileSheet('settings'));
$('settingsClose').addEventListener('click',closeSheets);$('helpClose').addEventListener('click',closeSheets);$('sheetBackdrop').addEventListener('click',closeSheets);
$('helpButton').addEventListener('click',()=>{if(mobileLayout.matches)openMobileSheet('help');else{$('help').hidden=!$('help').hidden;$('helpButton').setAttribute('aria-expanded',!$('help').hidden);}});
mobileLayout.addEventListener('change',()=>closeSheets());
if(mobileLayout.matches){$('settingsPanel').setAttribute('aria-hidden','true');$('settingsPanel').inert=true;}
for(const [color,hex] of Object.entries(COLORS)){const el=document.createElement('span'),dot=document.createElement('i');dot.style.background=hex;el.append(dot,document.createTextNode(COLOR_NAMES[color]));$('colorLegend').append(el);}

// 与可见操作共用函数；只有完成动画并提交状态后才返回成功。
const lifecycle=new AbortController();
if(document.modelContext?.registerTool){
  const register=tool=>{try{Promise.resolve(document.modelContext.registerTool(tool,{signal:lifecycle.signal})).catch(()=>{});}catch{}};
  register({name:'rotate_cube_layer',title:'旋转形体',description:'以动画旋转正方体层、球体半球或 Pyraminx 顶点层。',inputSchema:{type:'object',properties:{axis:{type:'string',enum:[...AXES,...TETRA_AXES]},direction:{type:'integer',enum:[-1,1]}},required:['axis','direction'],additionalProperties:false},annotations:{readOnlyHint:false},async execute(input){if(!input||!activeAxes().includes(input.axis)||![-1,1].includes(input.direction))throw new Error('无效参数');if(locked())throw new Error('形体正在转动');const layer=state.layers[input.axis];await move(input.axis,layer,input.direction);return {shape:state.model.shape,axis:input.axis,layer:state.model.shape==='cube'?layer+1:state.model.shape==='sphere'?activeFace(input.axis,layer):layer===0?'tip':'main',moves:state.history.length};}});
  register({name:'configure_cube_order',title:'配置正方体颗粒度',description:'设置正方体每面的颗粒度（2 × 2 至 8 × 8）。',inputSchema:{type:'object',properties:{order:{type:'integer',minimum:2,maximum:8}},required:['order'],additionalProperties:false},annotations:{readOnlyHint:false},execute(input){configure(input?.order,'cube');return {shape:'cube',order:state.model.order};}});
}
buildLayerControls();syncControls();select('z',2);requestAnimationFrame(frame);
window.addEventListener('pagehide',()=>lifecycle.abort(),{once:true});
