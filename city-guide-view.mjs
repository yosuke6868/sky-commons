import * as THREE from 'three';
import {towerCityDirections,compassHeading,nearestCityInHeading} from './city-guide.mjs?v=5';

export function formatPlayerDistance(distance){
  return distance<1000?'1 km未満':'約'+Math.round(distance/1000).toLocaleString('ja-JP')+' km';
}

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
  const playerMarkers=new Map();
  function setPlayerMarkers(players){
    const seen=new Set();
    let changed=false;
    for(const {key,names,point,distance} of players){
      seen.add(key);
      const km=formatPlayerDistance(distance),textKey=names.join(',')+'|'+km;
      let marker=playerMarkers.get(key);
      if(marker?.textKey===textKey)continue;
      if(!marker){
        const label=document.createElement('span');
        label.className='city-guide-label';label.dataset.region='player';label.hidden=true;
        overlay.append(label);
        marker={label,point};playerMarkers.set(key,marker);
      }
      marker.textKey=textKey;
      marker.label.replaceChildren(...names.map(name=>{
        const row=document.createElement('span');row.textContent=name+' · '+km;return row;
      }));
      marker.label.hidden=true;changed=true;
    }
    for(const [key,marker] of playerMarkers)if(!seen.has(key)){
      marker.label.remove();playerMarkers.delete(key);changed=true;
    }
    if(changed){lastKey='';lastDraw=-Infinity}
  }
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
    for(const m of [...markers,...playerMarkers.values()]){
      projected.copy(m.point).applyMatrix4(matrix);
      if(projected.z<-1||projected.z>1||Math.abs(projected.x)>.97||Math.abs(projected.y)>.83){m.label.hidden=true;continue}
      candidates.push({m,x:(.5+projected.x/2)*w,y:(.5-projected.y/2)*h});
    }
    // Give center of view priority; stagger similar bearings without crowding.
    const isPlayer=m=>m.label.dataset.region==='player';
    candidates.sort((a,b)=>Number(isPlayer(a.m))-Number(isPlayer(b.m))||Math.abs(a.x-w/2)-Math.abs(b.x-w/2));
    const placed=[];
    let cityVisible=false;
    for(const {m,x,y} of candidates){
      const label=m.label;
      // Measure actual label bounds, including multi-player rows. Dimensions
      // change only on resize or label content changes, never within a frame.
      label.hidden=false;
      if(m.measureWidth!==w||m.measureKey!==m.textKey||!m.height){
        m.half=label.offsetWidth/2;m.height=label.offsetHeight;
        m.measureWidth=w;m.measureKey=m.textKey;
      }
      const {half,height}=m;
      if(x<half+4||x>w-half-4){label.hidden=true;continue}
      const shifts=isPlayer(m)?[0,-25,25,-50,50,-75,75,-100,100]:[0,-25,-50];
      const top=shifts.map(dy=>y+dy).find(yy=>yy-height>=108&&yy<h-55&&!placed.some(p=>p.top<yy+5&&p.bottom>yy-height-5&&Math.abs(p.x-x)<p.half+half+5));
      if(top===undefined){label.hidden=true;continue}
      label.style.transform='translate('+Math.round(x)+'px,'+Math.round(top)+'px) translate(-50%,-100%)';
      placed.push({x,top:top-height,bottom:top,half});
      if(!isPlayer(m))cityVisible=true;
    }
    if(cityVisible){hint.hidden=true;return}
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
  return {setPlayerMarkers,update,dispose(){hide();playerMarkers.clear();overlay.replaceChildren()}};
}
