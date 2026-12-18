import * as THREE from 'three';
import {towerCityDirections,compassHeading} from './city-guide.mjs?v=5';
import {guidePixels,placeGuideLabels} from './city-guide-layout.mjs?v=1';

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

// Test the static indoor shell at guide cadence, not the outside city
// or GPU depth buffer. World-space boxes cheaply reject unrelated floors.
export function createPillarOccluder(architecture){
  if(!architecture)return ()=>false;
  architecture.updateWorldMatrix(true,true);
  const blockers=[];
  architecture.traverseVisible(mesh=>{
    if(!mesh.isMesh||mesh.isInstancedMesh||Array.isArray(mesh.material))return;
    const {material,geometry}=mesh;
    if(!material.visible||material.transparent||!material.depthWrite||material.transmission>0)return;
    if(!geometry.boundingBox)geometry.computeBoundingBox();
    if(!geometry.boundingBox.isEmpty())blockers.push([mesh,geometry.boundingBox.clone().applyMatrix4(mesh.matrixWorld)]);
  });
  const ray=new THREE.Raycaster(),point=new THREE.Vector3(),hits=[];
  return (camera,target)=>{
    ray.ray.origin.copy(camera.position);
    ray.ray.direction.subVectors(target,camera.position).normalize();
    ray.near=camera.near;ray.far=Math.min(100,camera.position.distanceTo(target));
    for(const [mesh,bounds] of blockers){
      if(!mesh.visible||!ray.ray.intersectBox(bounds,point))continue;
      if(!bounds.containsPoint(camera.position)&&camera.position.distanceToSquared(point)>ray.far*ray.far)continue;
      hits.length=0;mesh.raycast(ray,hits);
      if(hits.length)return true;
    }
    return false;
  };
}

export function createCityGuide(scene,map,overlay){
  const architecture=scene.getObjectByName(map.id==='osaka'?'commons-architecture':map.id+' architecture');
  let occluded;
  const shaftPoint=new THREE.Vector3();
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
    return {label,point:new THREE.Vector3(city.x,top+40,city.z),shaft:new THREE.Vector3(city.x,top-12,city.z),player:false};
  });
  core.instanceMatrix.needsUpdate=glow.instanceMatrix.needsUpdate=true;
  core.instanceColor.needsUpdate=glow.instanceColor.needsUpdate=true;
  core.renderOrder=4;glow.renderOrder=3;
  scene.add(glow,core);
  const heading=document.createElement('span');heading.className='city-guide-heading';
  overlay.replaceChildren(heading,...markers.map(m=>m.label));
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
    const candidates=[],eyeKey=camera.position.x+','+camera.position.y+','+camera.position.z;
    for(const marker of [...markers,...playerMarkers.values()]){
      const {label,point,shaft,player}=marker;
      const pixel=guidePixels(projected.copy(point).applyMatrix4(matrix),w,h);
      if(!pixel){label.hidden=true;continue}
      if(!player){
        // Rotating in place changes the label projection, but not whether
        // the same pillar is occluded from this position.
        if(marker.eyeKey!==eyeKey){
          marker.eyeKey=eyeKey;
          occluded??=createPillarOccluder(architecture);
          shaftPoint.copy(shaft);
          marker.blocked=occluded(camera,shaftPoint);
          if(marker.blocked){
            shaftPoint.y-=Math.max(12,Math.abs(shaft.y-camera.position.y)*.21);
            marker.blocked=occluded(camera,shaftPoint);
          }
        }
        if(marker.blocked){label.hidden=true;continue}
      }
      // Cache actual DOM bounds, including multiple aliases in one cell.
      if(marker.measureWidth!==w||marker.measureKey!==marker.textKey||!marker.height){
        label.hidden=false;
        marker.half=label.offsetWidth/2;marker.height=label.offsetHeight;
        marker.measureWidth=w;marker.measureKey=marker.textKey;
      }
      candidates.push({marker,player,...pixel,half:marker.half,height:marker.height});
    }
    const {placed}=placeGuideLabels(candidates,w,h);
    const visible=new Set();
    for(const {marker,x,bottom} of placed){
      const label=marker.label;
      label.style.transform='translate('+Math.round(x)+'px,'+Math.round(bottom)+'px) translate(-50%,-100%)';
      label.hidden=false;visible.add(marker);
    }
    for(const {marker} of candidates)if(!visible.has(marker))marker.label.hidden=true;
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
