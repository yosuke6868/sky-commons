import * as THREE from 'three';
import {towerCityDirections,compassHeading,nearestCityInHeading} from './city-guide.mjs?v=5';
import {guidePixels,placeGuideLabels,guideHintArrow} from './city-guide-layout.mjs?v=1';

export function formatPlayerDistance(distance){
  return distance<1000?'1 km未満':'約'+Math.round(distance/1000).toLocaleString('ja-JP')+' km';
}

const cityLabelTop=city=>city.region==='overseas'?1580:870;
const formatCityLabel=city=>city.name+' · '+Math.round(city.distanceKm).toLocaleString('ja-JP')+' km';
function makeLabel(region){
  const label=document.createElement('span');
  label.className='city-guide-label';label.dataset.region=region;label.hidden=true;
  return label;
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
    const top=cityLabelTop(city), height=top-city.base;
    for(const [mesh,width] of [[core,29],[glow,96]]){
      dummy.position.set(city.x,city.base+height/2,city.z);
      dummy.scale.set(width,height,width);
      dummy.updateMatrix();mesh.setMatrixAt(i,dummy.matrix);
    }
    const [shaft,halo]=palette[city.region];
    core.setColorAt(i,tint.setHex(shaft));glow.setColorAt(i,tint.setHex(halo));
    const label=makeLabel(city.region);
    label.textContent=formatCityLabel(city);
    return {label,point:new THREE.Vector3(city.x,top+40,city.z),player:false};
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
        const label=makeLabel('player');
        overlay.append(label);
        marker={label,point,player:true};playerMarkers.set(key,marker);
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
    for(const marker of [...markers,...playerMarkers.values()]){
      const {label,point,player}=marker;
      const pixel=guidePixels(projected.copy(point).applyMatrix4(matrix),w,h);
      if(!pixel){label.hidden=true;continue}
      // Cache actual DOM bounds, including multiple aliases in one cell.
      if(marker.measureWidth!==w||marker.measureKey!==marker.textKey||!marker.height){
        label.hidden=false;
        marker.half=label.offsetWidth/2;marker.height=label.offsetHeight;
        marker.measureWidth=w;marker.measureKey=marker.textKey;
      }
      candidates.push({marker,player,...pixel,half:marker.half,height:marker.height});
    }
    const {placed,cityVisible}=placeGuideLabels(candidates,w,h);
    const visible=new Set();
    for(const {marker,x,bottom} of placed){
      const label=marker.label;
      label.style.transform='translate('+Math.round(x)+'px,'+Math.round(bottom)+'px) translate(-50%,-100%)';
      label.hidden=false;visible.add(marker);
    }
    for(const {marker} of candidates)if(!visible.has(marker))marker.label.hidden=true;
    if(cityVisible){hint.hidden=true;return}
    const nearest=nearestCityInHeading(targets,yaw);
    if(!nearest){hint.hidden=true;return}
    const {city,delta}=nearest;
    const elevation=Math.atan2(cityLabelTop(city)+40-camera.position.y,Math.hypot(city.x-camera.position.x,city.z-camera.position.z));
    const arrow=guideHintArrow({delta,elevation,pitch:camera.rotation.x,fov:camera.fov,aspect:camera.aspect});
    const text=arrow+' '+formatCityLabel(city);
    if(hint.textContent!==text)hint.textContent=text;
    hint.dataset.region=city.region;hint.hidden=false;
  }
  let disposed=false;
  function dispose(){
    if(disposed)return;disposed=true;
    hide();playerMarkers.clear();overlay.replaceChildren();
    scene.remove(core,glow);
    core.dispose();glow.dispose();core.material.dispose();glow.material.dispose();geometry.dispose();
  }
  return {setPlayerMarkers,update,dispose};
}
