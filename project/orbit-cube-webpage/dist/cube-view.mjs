import * as THREE from './vendor/three.module.min.js';
import {COLORS,AXES,TETRA_VERTICES,TETRA_FACES} from './cube-model.mjs';

function orientationQuaternion(piece){
  const m=piece.orientation;
  return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().set(m[0],m[1],m[2],0,m[3],m[4],m[5],0,m[6],m[7],m[8],0,0,0,0,1));
}
// 每个贴片使用真实平面几何；标准模式的 width === height。
export function stickerGeometry(width,height){return new THREE.PlaneGeometry(width,height);}
function sphereOctantGeometry(home){
  const [hx,hy,hz]=home,segments=10,gap=.018;
  const quadrant=hx===1&&hz===1?0:hx===1?1:hz===0?2:3;
  const lon0=quadrant*Math.PI/2+gap,lon1=(quadrant+1)*Math.PI/2-gap;
  const lat0=(hy?1:-1)*gap,lat1=(hy?1:-1)*(Math.PI/2-gap);
  const vertices=[],indices=[];
  for(let iy=0;iy<=segments;iy++)for(let ix=0;ix<=segments;ix++){
    const lon=lon0+(lon1-lon0)*ix/segments,lat=lat0+(lat1-lat0)*iy/segments,r=1.62*Math.cos(lat);
    vertices.push(r*Math.sin(lon),1.62*Math.sin(lat),r*Math.cos(lon));
  }
  const row=segments+1;
  for(let y=0;y<segments;y++)for(let x=0;x<segments;x++){
    const a=y*row+x,b=a+1,c=a+row,d=c+1;
    if(hy)indices.push(a,b,c,b,d,c);else indices.push(a,c,b,b,c,d);
  }
  let geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));geometry.setIndex(indices);
  const indexed=geometry;geometry=geometry.toNonIndexed();indexed.dispose();
  const position=geometry.getAttribute('position'),colors=[];
  const palette={px:COLORS.red,nx:COLORS.orange,py:COLORS.white,ny:COLORS.yellow,pz:COLORS.green,nz:COLORS.blue};
  for(let i=0;i<position.count;i+=3){
    const center=new THREE.Vector3();for(let j=0;j<3;j++)center.add(new THREE.Vector3().fromBufferAttribute(position,i+j));center.normalize();
    const values=[Math.abs(center.x),Math.abs(center.y),Math.abs(center.z)],axis=values.indexOf(Math.max(...values));
    const colorKey=axis===0?(center.x>=0?'px':'nx'):axis===1?(center.y>=0?'py':'ny'):(center.z>=0?'pz':'nz');
    const color=new THREE.Color(palette[colorKey]);for(let j=0;j<3;j++)colors.push(color.r,color.g,color.b);
  }
  geometry.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));geometry.computeVertexNormals();return geometry;
}
function tetraCoreGeometry(){
  const vertices=[];
  for(const face of TETRA_FACES){
    const keys=Object.keys(TETRA_VERTICES).filter(key=>key!==face.opposite);
    for(const key of keys)vertices.push(...TETRA_VERTICES[key].map(v=>v*.38));
  }
  const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));geometry.computeVertexNormals();return geometry;
}
function tetraPieceBodyGeometry(piece){
  const outer=piece.homeVertices.map(v=>new THREE.Vector3(...v)),inner=outer.map(v=>v.clone().multiplyScalar(.34)),triangles=[];
  const add=(...points)=>triangles.push(...points.flatMap(point=>point.toArray()));
  add(outer[0],outer[1],outer[2]);add(inner[2],inner[1],inner[0]);
  for(let i=0;i<3;i++){const j=(i+1)%3;add(outer[i],inner[i],outer[j]);add(outer[j],inner[i],inner[j]);}
  const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.Float32BufferAttribute(triangles,3));geometry.computeVertexNormals();return geometry;
}
function tetraTileGeometry(piece){
  const normal=new THREE.Vector3(...piece.normal).normalize(),center=new THREE.Vector3();piece.homeVertices.forEach(v=>center.add(new THREE.Vector3(...v)));center.multiplyScalar(1/3);
  const points=piece.homeVertices.map(v=>new THREE.Vector3(...v).lerp(center,.055).addScaledVector(normal,.02));
  const cross=new THREE.Vector3().subVectors(points[1],points[0]).cross(new THREE.Vector3().subVectors(points[2],points[0]));if(cross.dot(normal)<0)[points[1],points[2]]=[points[2],points[1]];
  const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.Float32BufferAttribute(points.flatMap(v=>v.toArray()),3));geometry.computeVertexNormals();return geometry;
}
export class CubeView {
  constructor(canvas,viewport){
    this.canvas=canvas;this.viewport=viewport;this.meshes=new Map();this.geometries=[];this.dirty=true;this.liveTurn=null;
    this.renderer=new THREE.WebGLRenderer({canvas,antialias:true,alpha:true,powerPreference:'low-power'});
    this.renderer.setClearColor(0x102629,0);this.renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,2));
    this.renderer.outputColorSpace=THREE.SRGBColorSpace;this.renderer.toneMapping=THREE.NoToneMapping;
    this.scene=new THREE.Scene();this.root=new THREE.Group();this.scene.add(this.root);
    this.camera=new THREE.OrthographicCamera(-2.7,2.7,2.7,-2.7,.1,100);
    this.azimuth=Math.PI/4;this.elevation=Math.atan(1/Math.sqrt(2));this.zoom=1;
    this.cameraMotion=null;this.updateCamera();
    this.scene.add(new THREE.HemisphereLight(0xffffff,0x345550,2.15));
    const light=new THREE.DirectionalLight(0xffffff,2.2);light.position.set(4,8,6);this.scene.add(light);
    this.bodyMaterial=new THREE.MeshStandardMaterial({color:0x102023,roughness:.65,metalness:.12,side:THREE.DoubleSide});
    this.faceMaterials=Object.fromEntries(Object.entries(COLORS).map(([k,v])=>[k,new THREE.MeshBasicMaterial({color:v,side:THREE.DoubleSide,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1})]));
    this.tetraBodyMaterials=Object.fromEntries(Object.entries(COLORS).map(([k,v])=>[k,new THREE.MeshStandardMaterial({color:new THREE.Color(v).multiplyScalar(.48),roughness:.72,metalness:.02,side:THREE.DoubleSide})]));
    this.shapeMaterial=new THREE.MeshStandardMaterial({vertexColors:true,roughness:.52,metalness:.05,flatShading:true,side:THREE.DoubleSide});
    this.wireMaterial=new THREE.LineBasicMaterial({color:0x102326,transparent:true,opacity:.46});
    this.lineMaterial=new THREE.LineBasicMaterial({color:0xffdf88,transparent:true,opacity:.9});
    this.highlight=null;
    this.resizeObserver=new ResizeObserver(()=>this.resize());this.resizeObserver.observe(viewport);this.resize();
  }
  resize(){
    const rect=this.viewport.getBoundingClientRect(),w=Math.max(1,rect.width),h=Math.max(1,rect.height),aspect=w/h;
    this.renderer.setSize(w,h,false);
    const half=2.65;this.camera.left=-half*aspect;this.camera.right=half*aspect;this.camera.top=half;this.camera.bottom=-half;
    this.camera.updateProjectionMatrix();this.dirty=true;
  }
  setModel(model){
    this.highlightPieces([]);
    this.model=model;this.root.clear();for(const g of this.geometries)g.dispose();this.geometries=[];this.meshes.clear();this.highlight=null;
    if(model.shape==='sphere'){
      for(const p of model.pieces){
        const group=new THREE.Group();group.quaternion.copy(orientationQuaternion(p));
        const geometry=sphereOctantGeometry(p.home);this.geometries.push(geometry);
        const mesh=new THREE.Mesh(geometry,this.shapeMaterial);mesh.userData.pieceId=p.id;group.add(mesh);
        const edges=new THREE.EdgesGeometry(geometry,28);this.geometries.push(edges);group.add(new THREE.LineSegments(edges,this.wireMaterial));
        this.root.add(group);this.meshes.set(p.id,group);
      }
      this.dirty=true;return;
    }
    if(model.shape==='tetra'){
      // 三角贴片不是平面占位，而是带厚度的楔形实体；转动时实体一起替换原槽位。
      const core=tetraCoreGeometry();this.geometries.push(core);this.root.add(new THREE.Mesh(core,this.bodyMaterial));
      for(const p of model.pieces){
        const group=new THREE.Group();group.quaternion.copy(orientationQuaternion(p));const bodyGeometry=tetraPieceBodyGeometry(p);this.geometries.push(bodyGeometry);
        const body=new THREE.Mesh(bodyGeometry,this.tetraBodyMaterials?.[p.color]||this.bodyMaterial);body.userData.pieceId=p.id;group.add(body);
        const geometry=tetraTileGeometry(p);this.geometries.push(geometry);
        const mesh=new THREE.Mesh(geometry,this.faceMaterials[p.color]);mesh.userData.pieceId=p.id;group.add(mesh);
        const edgeGeometry=new THREE.EdgesGeometry(geometry);this.geometries.push(edgeGeometry);group.add(new THREE.LineSegments(edgeGeometry,this.wireMaterial));
        this.root.add(group);this.meshes.set(p.id,group);
      }
      this.dirty=true;return;
    }
    for(const p of model.pieces){
      const {size,center}=model.geometry(p),group=new THREE.Group();group.position.fromArray(center);group.quaternion.copy(orientationQuaternion(p));
      const box=new THREE.BoxGeometry(...size);this.geometries.push(box);
      const body=new THREE.Mesh(box,this.bodyMaterial);body.userData.pieceId=p.id;group.add(body);
      for(const sticker of p.stickers){
        const normal=new THREE.Vector3(...sticker.normal),axis=sticker.normal.findIndex(v=>v!==0);
        const dims=axis===0?[size[2],size[1]]:axis===1?[size[0],size[2]]:[size[0],size[1]];
        const geometry=stickerGeometry(dims[0]*.89,dims[1]*.89);this.geometries.push(geometry);
        const mesh=new THREE.Mesh(geometry,this.faceMaterials[sticker.color]);
        mesh.position.copy(normal).multiplyScalar(size[axis]/2+.001);
        mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0,0,1),normal);mesh.userData.pieceId=p.id;
        mesh.userData.stickerColor=sticker.color;mesh.userData.dimensions=dims.map(d=>d*.89);
        group.add(mesh);
      }
      this.root.add(group);this.meshes.set(p.id,group);
    }
    this.dirty=true;
  }
  beginTurn(axis,layer){
    this.showHighlight(null);
    this.liveTurn={axis,layer,entries:this.model.selected(axis,layer).map(p=>{const group=this.meshes.get(p.id);return {group,position:group.position.clone(),quaternion:group.quaternion.clone()};})};
  }
  setTurnAngle(degrees){
    if(!this.liveTurn)return;
    const axis=this.model.shape==='tetra'?new THREE.Vector3(...TETRA_VERTICES[this.liveTurn.axis]).normalize():new THREE.Vector3().setComponent(AXES.indexOf(this.liveTurn.axis),1);
    const q=new THREE.Quaternion().setFromAxisAngle(axis,degrees*Math.PI/180);
    for(const item of this.liveTurn.entries){item.group.position.copy(item.position).applyQuaternion(q);item.group.quaternion.copy(q).multiply(item.quaternion);}
    this.dirty=true;
  }
  commitTurn(){
    // 原网格保留，只校正微小浮点误差；没有重新创建 DOM 或网格。
    for(const p of this.model.pieces){const group=this.meshes.get(p.id);group.position.fromArray(this.model.geometry(p).center);group.quaternion.copy(orientationQuaternion(p));}
    this.liveTurn=null;this.dirty=true;
  }
  updateCamera(){
    const c=Math.cos(this.elevation);this.camera.position.set(9*c*Math.sin(this.azimuth),9*Math.sin(this.elevation),9*c*Math.cos(this.azimuth));
    this.camera.up.set(0,1,0);this.camera.lookAt(0,0,0);this.camera.zoom=this.zoom;this.camera.updateProjectionMatrix();this.dirty=true;
  }
  setView(name,time){
    const targets={iso:[Math.PI/4,Math.atan(1/Math.sqrt(2))],front:[0,0],top:[0,Math.PI/2-0.000001],side:[Math.PI/2,0]};
    const target=targets[name];if(!target)return;
    const startA=this.azimuth;let da=target[0]-startA;da=Math.atan2(Math.sin(da),Math.cos(da));
    this.cameraMotion={start:time,from:[startA,this.elevation],to:[startA+da,target[1]]};
  }
  showHighlight(id){
    if(this.highlight){this.highlight.parent?.remove(this.highlight);this.highlight.geometry.dispose();this.highlight=null;}
    if(id&&this.meshes.has(id)&&this.model.shape==='cube'){
      const p=this.model.pieces.find(p=>p.id===id),size=this.model.geometry(p).size;
      const box=new THREE.BoxGeometry(...size.map(x=>x*1.025));const lines=new THREE.EdgesGeometry(box);box.dispose();
      this.highlight=new THREE.LineSegments(lines,this.lineMaterial);this.meshes.get(id).add(this.highlight);
    }
    this.dirty=true;
  }
  highlightPieces(ids){
    for(const line of this.selectionLines||[]){line.parent?.remove(line);line.geometry.dispose();}this.selectionLines=[];
    if(this.model?.shape==='tetra')for(const id of ids){const group=this.meshes.get(id),sticker=group?.children.find(c=>c.isMesh&&c.geometry.getAttribute('position').count===3);if(!sticker)continue;
      const line=new THREE.LineSegments(new THREE.EdgesGeometry(sticker.geometry),this.lineMaterial);line.scale.setScalar(1.003);group.add(line);this.selectionLines.push(line);
    }this.dirty=true;
  }
  tick(time){
    if(this.cameraMotion){const t=Math.min(1,(time-this.cameraMotion.start)/350),e=t*t*(3-2*t),m=this.cameraMotion;
      this.azimuth=m.from[0]+(m.to[0]-m.from[0])*e;this.elevation=m.from[1]+(m.to[1]-m.from[1])*e;this.updateCamera();if(t===1)this.cameraMotion=null;
    }
    if(this.dirty){this.renderer.render(this.scene,this.camera);this.dirty=false;}
  }
  dispose(){this.resizeObserver.disconnect();for(const g of this.geometries)g.dispose();Object.values(this.faceMaterials).forEach(m=>m.dispose());Object.values(this.tetraBodyMaterials).forEach(m=>m.dispose());this.bodyMaterial.dispose();this.shapeMaterial.dispose();this.wireMaterial.dispose();this.lineMaterial.dispose();this.renderer.dispose();}
}
