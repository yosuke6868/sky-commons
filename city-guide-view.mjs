import * as THREE from 'three';
import {towerCityDirections,compassHeading,nearestCityInHeading} from './city-guide.mjs?v=5';

export function createCityGuide(scene,map,overlay){
  const targets=towerCityDirections(map);
  const geometry=new THREE.CylinderGeometry(1,1,1,8,1,true);
  const material=(color,opacity)=>new THREE.MeshBasicMaterial({
    color,opacity,transparent:true,depthWrite:false,toneMapped:false,fog:false
  });
  const core=new THREE.InstancedMesh(geometry,material(0xffffff,.90),targets.length);
  const glow=new THREE.InstancedMesh(geometry,material(0xffffff,.23),targets.length);
  core.name='World city pillars';glow.name='World city pillar glow';
  const dummy=new THREE.Object3D(),tint=new THREE.Color();
  const palette={domestic:[0xe4b0ff,0xb35eff],korea:[0xa0ffda,0x39d5a1],overseas:[0xffd58b,0xffa940]};
  const markers=targets.map((city,i)=>{
    const top=city.region==='overseas'?1580:870, height=top-city.base;
    for(const [mesh,width] of [[core,29],[glow,96]]){
      dummy.position.set(city.x,city.base+height/2,city.z);
      dummy.scale.set(width,height,width);
      dummy.updateMatrix();mesh.setMatrixAt(i,dummy.matrix);
    }
    const [shaft,halo]=palette[city.region];
    core.setColorAt(i,tint.setHex(shaft));glow.setColorAt(i,tint.setHex(halo));
    const label=document.createElement('span');
    label.className='city-guide-label';label.dataset.region=city.region;label.hidden=true;
    const distance=Math.round(city.distanceKm).toLocaleString('ja-JP');
    label.textContent=city.name+' · '+distance+' km';
    return {label,point:new THREE.Vector3(city.x,top+40,city.z)};
  });
  core.instanceMatrix.needsUpdate=glow.instanceMatrix.needsUpdate=true;
  core.instanceColor.needsUpdate=glow.instanceColor.needsUpdate=true;
  core.renderOrder=4;glow.renderOrder=3;
  scene.add(glow,core);
  const heading=document.createElement('span');heading.className='city-guide-heading';
  const hint=document.createElement('span');hint.className='city-guide-hint';hint.hidden=true;
  overlay.replaceChildren(heading,hint,...markers.map(m=>m.label));
  const projected=new THREE.Vector3(),matrix=new THREE.Matrix4();
  let lastHeading='',lastDraw=-Infinity,lastKey='',shown=false;
  function hide(){
    overlay.hidden=true;shown=false;
    lastDraw=-Infinity;lastKey='';
  }
  function update(camera,yaw,now,w,h,active){
    if(!active){if(shown)hide();return}
    if(!w||!h)return;
    if(!shown){overlay.hidden=false;shown=true}
    const key=[yaw,camera.rotation.x,camera.position.x,camera.position.y,camera.position.z,w,h].join(',');
    if(now-lastDraw<55||key===lastKey)return;
    lastDraw=now;lastKey=key;
    const direction=compassHeading(yaw),headingText=direction.cardinal+' '+String(direction.degrees).padStart(3,'0')+'°';
    if(headingText!==lastHeading){heading.textContent=headingText;lastHeading=headingText}
    matrix.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
    const candidates=[];
    for(const m of markers){
      projected.copy(m.point).applyMatrix4(matrix);
      if(projected.z<-1||projected.z>1||Math.abs(projected.x)>.97||Math.abs(projected.y)>.83){m.label.hidden=true;continue}
      candidates.push({m,x:(.5+projected.x/2)*w,y:(.5-projected.y/2)*h});
    }
    // Give center of view priority; stagger similar bearings without crowding.
    candidates.sort((a,b)=>Math.abs(a.x-w/2)-Math.abs(b.x-w/2));
    const placed=[];
    for(const {m,x,y} of candidates){
      const label=m.label, half=label.textContent.length*4+10;
      if(x<half+4||x>w-half-4){label.hidden=true;continue}
      const top=[y,y-25,y-50].find(yy=>yy>=108&&yy<h-55&&!placed.some(p=>Math.abs(p.y-yy)<24&&Math.abs(p.x-x)<p.half+half+5));
      if(top===undefined){label.hidden=true;continue}
      label.style.transform='translate('+Math.round(x)+'px,'+Math.round(top)+'px) translate(-50%,-100%)';
      label.hidden=false;placed.push({x,y:top,half});
    }
    if(placed.length){hint.hidden=true;return}
    const nearest=nearestCityInHeading(targets,yaw);
    if(!nearest){hint.hidden=true;return}
    const {city,delta}=nearest;
    const elevation=Math.atan2((city.region==='overseas'?1620:910)-camera.position.y,Math.hypot(city.x-camera.position.x,city.z-camera.position.z));
    const horizontal=Math.atan(Math.tan(camera.fov*Math.PI/360)*camera.aspect);
    const vertical=Math.abs(elevation-camera.rotation.x)>camera.fov*Math.PI/360*.68;
    const arrow=Math.abs(delta)<horizontal*.65&&vertical
      ?(elevation>camera.rotation.x?'↑':'↓'):(delta<0?'←':'→');
    const text=arrow+' '+city.name+' · '+Math.round(city.distanceKm).toLocaleString('ja-JP')+' km';
    if(hint.textContent!==text)hint.textContent=text;
    hint.dataset.region=city.region;hint.hidden=false;
  }
  return {update,dispose(){hide();overlay.replaceChildren()}};
}
