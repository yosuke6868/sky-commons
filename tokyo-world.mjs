import * as THREE from 'three';
import {attachBox,cylinder,signage,seededRandom,texture} from './world-primitives.mjs';
import {ecef,earthToLocal} from './geo.mjs';
import {TOKYO_SITE,AZABUDAI_SITE} from './maps.mjs';
import {materials} from './world-materials.mjs';
import {landscape} from './world.mjs';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js';
import {leafGeometry} from './graphics.mjs';

const metal=(color,roughness=.38,metalness=.55)=>new THREE.MeshStandardMaterial({color,roughness,metalness});
const lamp=(color=0xffdfb2)=>new THREE.MeshStandardMaterial({color,emissive:color,emissiveIntensity:2,roughness:.52});
const geoPoint=(site,active)=>ecef(site.lat,site.lon,site.ground).applyMatrix4(earthToLocal(active));
function writeBeamMatrix(dummy,a,b,r,start,end){
  start.fromArray(a);end.fromArray(b).sub(start);
  const length=end.length();
  dummy.position.copy(start).addScaledVector(end,.5);
  dummy.quaternion.setFromUnitVectors(BEAM_UP,end.normalize());
  dummy.scale.set(r,length,r);
  dummy.updateMatrix();
}
const BEAM_UP=new THREE.Vector3(0,1,0);
function perimeter(w,d,c,shape){
  if(shape==="round")return Array.from({length:32},(_,i)=>[Math.cos(i*Math.PI/16)*w/2,Math.sin(i*Math.PI/16)*d/2]);
  const x=w/2,z=d/2;return [[-x+c,-z],[x-c,-z],[x,-z+c],[x,z-c],[x-c,z],[-x+c,z],[-x,z-c],[-x,-z+c]];
}
// Batch opaque direct architectural components by material and occupied floor.
 // Door groups (raycast), glass, plants and other instance groups stay independent.
export function batchDeckArchitecture(root,levels){
  const buckets=new Map();
  for(const o of [...root.children]){
    if(!o.isMesh||o.isInstancedMesh||Array.isArray(o.material)||o.material.transparent||o.geometry.type==='ExtrudeGeometry')continue;
    const y=levels.reduce((a,b)=>Math.abs(o.position.y-a)<Math.abs(o.position.y-b)?a:b);
    const key=o.material.uuid+':'+y;
    if(!buckets.has(key))buckets.set(key,[]);buckets.get(key).push(o);
  }
  for(const meshes of buckets.values()){
    if(meshes.length<3)continue;
    const geometries=meshes.map(o=>{o.updateMatrix();return o.geometry.clone().applyMatrix4(o.matrix)});
    const combined=mergeGeometries(geometries,false);geometries.forEach(g=>g.dispose());
    if(!combined)continue;
    const batch=new THREE.Mesh(combined,meshes[0].material);batch.name='deck-architecture-batch';
    for(const o of meshes){root.remove(o);o.geometry.dispose()}root.add(batch);
  }
}
function polygonSlab(root,mat,points,y,depth=.22){
  const shape=new THREE.Shape(points.map(([x,z])=>new THREE.Vector2(x,-z)));
  const geometry=new THREE.ExtrudeGeometry(shape,{depth,bevelEnabled:false});const uv=geometry.attributes.uv;for(let i=0;i<uv.count;i++)uv.setXY(i,uv.getX(i)/4,uv.getY(i)/4);
  const mesh=new THREE.Mesh(geometry,mat);
  mesh.rotation.x=-Math.PI/2;mesh.position.y=y-depth;mesh.receiveShadow=true;root.add(mesh);return mesh;
}
// Original architectural interpretation. Survey data is intentionally excluded
// only from the modelled towers' overlapping footprints.
export function makeTokyoTower(root,origin,active,light){
  const group=new THREE.Group();group.name='Tokyo Tower lattice';group.position.copy(origin);root.add(group);
  const red=metal(0xe35229,.58,.22),white=metal(0xe7e5dc,.65,.13),dark=metal(0x3b454a);
  const mats=[red,white];const levels=[[0,39],[25,33],[50,27],[75,22],[100,17],[125,13],[146,10],[157,9],[180,7],[205,5.5],[230,4],[245,3.4],[256,2.4],[275,1.5],[300,.95],[333,.18]];
  const corners=r=>[[-r,-r],[r,-r],[r,r],[-r,r]];
  // A level is an independent culling unit. Reuse one unscaled box buffer
  // for every beam instead of constructing 200+ individual boxes.
  const beamGeometry=new THREE.BoxGeometry(),dummy=new THREE.Object3D(),levelsByMesh=[];
  const start=new THREE.Vector3(),end=new THREE.Vector3();
  for(let i=0;i<levels.length-1;i++){
    const [a,r]=levels[i],[b,s]=levels[i+1],m=mats[Math.floor((a+7)/36)%2],p=corners(r),q=corners(s);
    if(active&&(a===146||a===245))continue; // Playable panoramic bands remain unobstructed.
    const beams=new THREE.InstancedMesh(beamGeometry,m,16);
    beams.name='Tokyo Tower lattice level '+i;
    let instance=0;
    const add=(x,y,width)=>{
      writeBeamMatrix(dummy,x,y,width,start,end);
      beams.setMatrixAt(instance++,dummy.matrix);
    };
    for(let j=0;j<4;j++){
      const k=(j+1)%4;
      add([p[j][0],a,p[j][1]],[q[j][0],b,q[j][1]],Math.max(.25,r*.095));
      add([p[j][0],a,p[j][1]],[p[k][0],a,p[k][1]],Math.max(.22,r*.05));
      add([p[j][0],a,p[j][1]],[q[k][0],b,q[k][1]],Math.max(.18,r*.045));
      add([p[k][0],a,p[k][1]],[q[j][0],b,q[j][1]],Math.max(.18,r*.045));
    }
    beams.computeBoundingSphere();group.add(beams);levelsByMesh.push(beams);
  }
  if(!active){
    for(const [y,w,h] of [[150,24,8],[250,13,5]]){
      attachBox(group,dark,0,y,0,w,h,w);
      const band=lamp(0xffcda0);band.emissiveIntensity=1.15*light.night;
      for(const z of [-w/2-.03,w/2+.03])attachBox(group,band,0,y+.5,z,w-.6,h*.45,.10);
      for(const x of [-w/2-.03,w/2+.03])attachBox(group,band,x,y+.5,0,.10,h*.45,w-.6);
    }
  }
  const beacon=lamp(0xff3b25);cylinder(group,beacon,0,333,0,.23,1,.23,12);
  return {
    update(){red.emissive.setHex(0xd43412);red.emissiveIntensity=light.night*.52;white.emissive.setHex(0xffcb99);white.emissiveIntensity=light.night*.22;},
    // The scene-wide disposer owns shared geometry/materials; release the
    // instance-specific buffers here when leaving the tower.
    dispose(){for(const mesh of levelsByMesh)mesh.dispose();levelsByMesh.length=0;}
  };
}
function makeAzabudaiTower(root,origin,active,light){
  const g=new THREE.Group();g.name='Mori JP Tower silhouette';g.position.copy(origin);root.add(g);
  const wall=metal(0x536b7c,.25,.65),frame=metal(0x9ca6a8,.35,.6),lit=lamp(0xffd6ab);
  const rand=seededRandom(241),dummy=new THREE.Object3D(),paneGeometry=new THREE.BoxGeometry(1,1,1);
  const windows=[],height=330;
  for(let y=4;y<height-4;y+=4.6){
    // This shaft remains outside the playable sky lobby.
    if(active&&y>142&&y<164)continue;
    const w=y<280?43-(y/280)*4:39-(y-280)*.31,d=w*.82;
    attachBox(g,wall,0,y,0,w,4.6,d);
    for(const sign of [-1,1]){
      for(let x=-w/2+2;x<w/2-1;x+=2.8)if(rand()>.72)windows.push([x,y,sign*(d/2+.12),2.1,2.5,.12]);
      for(let z=-d/2+2;z<d/2-1;z+=2.8)if(rand()>.72)windows.push([sign*(w/2+.12),y,z,.12,2.5,2.1]);
      attachBox(g,frame,sign*w/2,y,0,.11,.14,d);
      attachBox(g,frame,0,y,sign*d/2,w,.14,.11);
    }
  }
  const mesh=new THREE.InstancedMesh(paneGeometry,lit,windows.length);
  windows.forEach(([x,y,z,w,h,d],i)=>{dummy.position.set(x,y,z);dummy.scale.set(w,h,d);dummy.updateMatrix();mesh.setMatrixAt(i,dummy.matrix)});g.add(mesh);
  mesh.computeBoundingSphere();
  return {update(){lit.emissiveIntensity=light.night*1.3;mesh.visible=light.night>.10;}};
}
// Original tower exterior silhouettes, outside the playable observation bands.
// Only the occupied tower is modelled; surrounding city comes from survey data.
function makeRegionalTower(scene,map,light){
  const g=new THREE.Group();g.name=map.id+' exterior';scene.add(g);
  const depth=map.site.height-map.site.ground,shape=map.profile,base=-depth;
  const total=shape==='landmark'?296:shape==='hotel'?150:shape==='garden'?240:555;
  const heightAt=y=>shape==='hotel'?34:shape==='landmark'? (y<180?49:y<260?43:36):shape==='garden'?46:Math.max(10,72*(1-y/total)**.65);
  const wall=metal(shape==='hotel'?0x677e90:shape==='landmark'?0x5b656e:0x657e8f,.33,.50),lit=lamp(0xffdbad),rand=seededRandom(7221);
  const windows=[],dummy=new THREE.Object3D();
  const bands=map.levels.map(f=>{const d=map.deck(f);return [depth+d.y-.3,depth+d.y+(d.height||4.55)+.3]});
  for(let y=0;y<total;){
    const step=Math.min(4.3,total-y),mid=y+step/2;
    if(bands.some(([lo,hi])=>y<hi&&y+step>lo)){y+=step;continue}
    const w=heightAt(mid),round=shape==='hotel'||shape==='seoul',d=round?w:w*.92;
    if(round)cylinder(g,wall,0,base+mid,0,w/2,step,w/2,32);
    else attachBox(g,wall,0,base+mid,0,w,step,d);
    if(round){
      const count=Math.max(8,Math.floor(Math.PI*w/3.2));
      for(let i=0;i<count;i++)if(rand()>.72){const a=i/count*Math.PI*2;windows.push([Math.sin(a)*(w/2+.08),base+mid,Math.cos(a)*(w/2+.08),2.1,step*.50,.12,a])}
    }else{
      for(const sign of [-1,1]){
        for(let x=-w/2+1.6;x<w/2-1;x+=3)if(rand()>.72)windows.push([x,base+mid,sign*(d/2+.08),2.1,step*.5,.12,0]);
        for(let z=-d/2+1.6;z<d/2-1;z+=3)if(rand()>.72)windows.push([sign*(w/2+.08),base+mid,z,2.1,step*.5,.12,Math.PI/2]);
      }
    }
    y+=step;
  }
  const panes=new THREE.InstancedMesh(new THREE.BoxGeometry(),lit,windows.length);
  windows.forEach(([x,y,z,w,h,d,a],i)=>{dummy.position.set(x,y,z);dummy.scale.set(w,h,d);dummy.rotation.y=a;dummy.updateMatrix();panes.setMatrixAt(i,dummy.matrix)});
  panes.computeBoundingSphere();g.add(panes);
  const beacon=lamp(0xff4027);cylinder(g,beacon,0,base+total+.2,0,.22,.45,.22,12);
  return {update(){panes.visible=light.night>.08;lit.emissiveIntensity=light.night*1.2;beacon.emissiveIntensity=light.night*1.7}};
}
export function createTokyoWorld(scene,{map,quality,light,onVisualChange=()=>{}}){
  const isTower=map.id==='tokyo-tower',regional=!!map.region,root=new THREE.Group(),colliders=[],interactables=[],windowPosts=[];
  root.name=map.id+' architecture';scene.add(root);
  const mat=materials(quality,onVisualChange),updateLandscape=landscape(scene,light,{includeTower:false,groundY:-map.site.height-45});
  const hemi=new THREE.HemisphereLight(0xdceaff,0x988779,.4),sun=new THREE.DirectionalLight(0xffebd6,1.12);
  scene.add(hemi,sun);
  const floorMat=mat.nwStone,finish=mat.marble,frame=mat.nwFrame,accent=mat.bronze,ceiling=mat.ceiling;
  const glow=mat.lamp,glass=mat.nwGlass,fabric=mat.fabric;
  const pools=Array.from({length:4},()=>{const p=new THREE.PointLight(0xffdfae,0,14,2);scene.add(p);return p});
  const key=new THREE.DirectionalLight(0xffecd1,.8);
  key.castShadow=true;key.shadow.mapSize.set(quality.shadowSize,quality.shadowSize);
  Object.assign(key.shadow.camera,{left:-20,right:20,top:20,bottom:-20,near:.2,far:50});
  key.shadow.normalBias=.018;scene.add(key,key.target);
  function seat(x,y,z,w,d){
    attachBox(root,mat.deck,x,y+.17,z,w-.10,.33,d-.10);
    const cushion=new THREE.Mesh(new RoundedBoxGeometry(w,.21,d,3,.09),fabric);
    cushion.position.set(x,y+.43,z);cushion.castShadow=true;root.add(cushion);
  }
  function planted(x,y,z,w,d,seed){
    attachBox(root,mat.pot,x,y+.29,z,w,.58,d);
    attachBox(root,mat.soil,x,y+.585,z,w-.09,.025,d-.09);
    const rand=seededRandom(seed),count=Math.max(60,Math.round(quality.leafCount*.65)),leaves=new THREE.InstancedMesh(leafGeometry(),mat.leaf,count);
    const dummy=new THREE.Object3D(),color=new THREE.Color();
    for(let i=0;i<count;i++){
      const cluster=i%5,a=i*2.399,r=.10+rand()*.33,h=.60+rand()*.64;
      dummy.position.set(x+Math.cos(a)*r*.85,y+h,z+(cluster-2)*d*.16+Math.sin(a)*r);
      const size=.17+rand()*.25;dummy.scale.set(size*.75,size,size);dummy.rotation.set((rand()-.5)*1.6,a,(rand()-.5)*1.4);dummy.updateMatrix();
      leaves.setMatrixAt(i,dummy.matrix);color.setHSL(.22+rand()*.08,.38+rand()*.28,.30+rand()*.18);leaves.setColorAt(i,color);
    }
    leaves.computeBoundingSphere();root.add(leaves);
  }
  function solid(floor,x,z,w,d){colliders.push({floor,minX:x-w/2,maxX:x+w/2,minZ:z-d/2,maxZ:z+d/2})}
  for(const floor of map.levels){
    const d=map.deck(floor),y=d.y,points=perimeter(d.width,d.depth,d.chamfer,d.shape),h=d.height??(isTower?3.35:4.55);
    polygonSlab(root,floorMat,points,y,.28);polygonSlab(root,ceiling,points,y+h+.22,.22);
    for(let i=0;i<points.length;i++){
      const [x1,z1]=points[i],[x2,z2]=points[(i+1)%points.length],length=Math.hypot(x2-x1,z2-z1),n=Math.max(1,Math.ceil(length/(isTower?2.4:3.8)));
      const dx=(x2-x1)/n,dz=(z2-z1)/n,theta=-Math.atan2(z2-z1,x2-x1);
      for(let j=0;j<n;j++){
        const x=x1+dx*(j+.5),z=z1+dz*(j+.5),w=length/n;
        attachBox(root,glass,x,y+h/2,z,w,h-.14,.025,theta);
        attachBox(root,frame,x,y+.07,z,w,.14,.18,theta);
        // Rubber glazing gasket, recessed kick plate and slim sill reflect
        // architectural scale without obstructing the panoramic opening.
        attachBox(root,mat.nwGasket,x*.996,y+.155,z*.996,w,.032,.045,theta);
        attachBox(root,mat.nwGasket,x*.996,y+h-.155,z*.996,w,.032,.045,theta);
        attachBox(root,mat.metal,x*.985,y+.20,z*.985,w,.045,.13,theta);attachBox(root,frame,x,y+h-.07,z,w,.14,.20,theta);
        attachBox(root,frame,x-dx/2,y+h/2,z-dz/2,isTower?.10:.14,h,.15);
        windowPosts.push({floor,x:x-dx/2,z:z-dz/2});
        attachBox(root,accent,x,y+.90,z,w,.065,.075,theta);
        attachBox(root,glow,x*.96,y+h-.12,z*.96,w-.12,.04,.085,theta);
      }
    }
    const coreW=isTower?(floor===150?6.6:3.2):regional?Math.min(11,d.width*.29):11,coreD=isTower?(floor===150?6.8:3.0):regional?Math.min(9,d.depth*.27):9;
    // Solid central core and operable elevator doors; one consistent raycast contract.
    attachBox(root,finish,0,y+h/2,0,coreW,h,coreD);
    solid(floor,0,0,coreW,coreD);
    // Wall panels, metal reveals and a warm illuminated cornice keep the core
    // readable as an actual architectural surface rather than an empty cube.
    for(const sign of [-1,1]){
      attachBox(root,accent,sign*(coreW/2+.035),y+.17,0,.08,.34,coreD);
      attachBox(root,accent,0,y+.17,sign*(coreD/2+.035),coreW,.34,.08);
      attachBox(root,glow,sign*(coreW/2+.035),y+h-.22,0,.055,.04,coreD);
      attachBox(root,glow,0,y+h-.22,sign*(coreD/2+.035),coreW,.04,.055);
      for(let z=-coreD/2+.9;z<coreD/2;z+=1.8)attachBox(root,frame,sign*(coreW/2+.04),y+h/2,z,.04,h-.45,.018);
      for(let x=-coreW/2+.9;x<coreW/2;x+=1.8)attachBox(root,frame,x,y+h/2,sign*(coreD/2+.04),.018,h-.45,.04);
    }
    const doorZ=coreD/2+.035,door=new THREE.Group();door.name='lift-'+map.id+'-'+floor;door.position.set(0,y,doorZ);root.add(door);
    attachBox(door,frame,0,1.12,0,2.25,2.24,.11);
    for(const x of [-.51,.51])attachBox(door,metal(0x9ca3a7,.28,.65),x,1.10,.068,.99,2.12,.035);
    attachBox(door,glow,0,2.35,.10,1.2,.045,.06);
    signage(door,d.label,0,2.65,.10,1.9,.40);interactables.push({floor,id:door.name,kind:'lift',mesh:door});
    if(isTower){
      // Tokyo Tower's compact perimeter gallery and mirrored Top Deck ceiling.
      if(floor===150){
        for(const z of [-7,7])for(let x=-8;x<=8;x+=4){attachBox(root,frame,x,y+h-.09,z,3.7,.10,.23);attachBox(root,glow,x,y+h-.15,z,3.35,.05,.10)}
        for(const x of [-7,7])for(let z=-4;z<=4;z+=4){attachBox(root,frame,x,y+h-.09,z,.23,.10,3.7);attachBox(root,glow,x,y+h-.15,z,.10,.05,3.35)}

        for(const z of [-7.8,7.8])for(const x of [-4,4]){seat(x,y,z,2.3,.70);solid(floor,x,z,2.3,.70)}
        for(const [x,z] of [[8,6],[8,-6]]){attachBox(root,frame,x,y+.018,z,1.8,.04,2.15);attachBox(root,glass,x,y+.045,z,1.65,.018,2);}
      }else{
        const mirror=mat.metal;
        for(let i=0;i<8;i++){const a=i*Math.PI/4;const facet=new THREE.Mesh(new THREE.ConeGeometry(.95,.36,3),mirror);facet.rotation.set(Math.PI,0,a);facet.position.set(Math.sin(a)*4,y+h-.12,Math.cos(a)*4);root.add(facet)}
      }
      signage(root,'TOKYO TOWER',0,y+2.7,-coreD/2-.04,3,.48,Math.PI);
    }else if(regional){
      // The same Harukas material, glazing, seating and warm pools are shared;
      // layouts remain individually adapted to each observation space.
      const w=d.width,dep=d.depth,round=d.shape==='round',style=map.profile;
      if(round){
        // Curved ceiling light rhythm with radial timber beams.
        for(let i=0;i<16;i++){const a=i*Math.PI/8;const r=w*.34;
          attachBox(root,mat.timber,Math.sin(a)*r,y+h-.09,Math.cos(a)*r,.18,.18,w*.23,a);
          attachBox(root,glow,Math.sin(a)*r,y+h-.20,Math.cos(a)*r,.055,.045,w*.18,a);
        }
        for(let i=0;i<8;i++){
          const a=(i+.5)*Math.PI/4,x=Math.sin(a)*w*.34,z=Math.cos(a)*dep*.34;
          // Tangential lounge seats in the circular gallery.
          const g=new THREE.Group();g.position.set(x,y,z);g.rotation.y=a;root.add(g);
          attachBox(g,mat.deck,0,.17,0,2.4,.34,.77);
          const cushion=new THREE.Mesh(new RoundedBoxGeometry(2.5,.20,.82,3,.09),fabric);cushion.position.y=.44;g.add(cushion);
          solid(floor,x,z,1.6,1.6);
        }
        // Planted islands adjacent to the core, away from the lift access.
        for(const sign of [-1,1]){const x=sign*(coreW/2+1.2);planted(x,y,0,1.0,2.0,Math.round(x*23+floor));solid(floor,x,0,1,2)}
      }else{
        const beamStep=style==='landmark'?1.1:.75;
        for(let x=-w*.41;x<=w*.41;x+=beamStep)attachBox(root,mat.timber,x,y+h-.10,0,.16,.17,dep*.78);
        for(const z of [-dep*.30,dep*.30])for(const x of [-w*.25,0,w*.25]){
          // Keep spawn and lift aisle clear.
          if(Math.hypot(x-d.spawn[0],z-d.spawn[1])<2.4)continue;
          seat(x,y,z,2.8,.85);solid(floor,x,z,2.8,.85);
        }
        for(const x of [-w*.39,w*.39])for(const z of [-dep*.17,dep*.17]){
          planted(x,y,z,1.2,2.6,Math.round(x*11+z*23+floor));solid(floor,x,z,1.2,2.6);
        }
        if(style==='garden'){
          // Green garden islands, low foliage and benches, without narrowing
          // the circulation route between the core and panorama windows.
          for(const sign of [-1,1]){
            const x=sign*w*.27;attachBox(root,mat.leaf,x,y+.012,0,5,.022,6);
            for(const z of [-2,2]){planted(x,y,z,1.2,2.0,Math.round(x*19+z+floor));solid(floor,x,z,1.2,2)}
          }
        }
      }
      signage(root,style==='landmark'?'SKY GARDEN':style==='hotel'?'TOP OF YOKOHAMA':style==='garden'?'SUNSHINE SKY PARK':'SEOUL SKY',0,y+3.0,-coreD/2-.045,4,.55,Math.PI);
    }else{
      // Azabudai: long clear glazing, timber ceiling rhythm, low seating and planters.
      for(let x=-15;x<=15;x+=.65){attachBox(root,mat.timber,x,y+h-.115,0,.17,.15,d.depth-.6);}
      for(const z of [-8.2,8.2])for(const x of [-12,0,12]){
        seat(x,y,z,2.8,.86);
        solid(floor,x,z,2.8,.86);
      }
      for(const x of [-15,15]){
        for(const z of [-5.8,5.8]){
          planted(x,y,z,1.2,2.4,Math.round(x*11+z*23+floor));solid(floor,x,z,1.2,2.4);
        }
      }
      signage(root,'SKY LOBBY',0,y+3.0,-coreD/2-.045,3,.55,Math.PI);
    }
  }
  batchDeckArchitecture(root,map.levels.map(f=>map.floorHeight(f)));
  root.traverse(o=>{if(o.isMesh&&!o.material.transparent){o.receiveShadow=true;if(o.geometry.type!=='ExtrudeGeometry')o.castShadow=true}});
  const structures=regional?[makeRegionalTower(scene,map,light)]:[makeTokyoTower(scene,geoPoint(TOKYO_SITE,map.site),isTower,light),makeAzabudaiTower(scene,geoPoint(AZABUDAI_SITE,map.site),!isTower,light)];
  function lightFloor(floor){const d=map.deck(floor),y=d.y,h=d.height??(isTower?3.35:4.55);key.position.set(-d.width*.36,y+h-.2,d.depth*.33);key.target.position.set(0,y,0);key.target.updateMatrixWorld();key.shadow.needsUpdate=true;for(let i=0;i<4;i++)pools[i].position.set((i%2?1:-1)*d.width*.32,y+h-.2,(i<2?1:-1)*d.depth*.32)}
  function updateLight(){
    updateLandscape();hemi.intensity=.14+.38*light.daylight;sun.position.copy(light.sunDirection).multiplyScalar(65);sun.intensity=1.12*light.daylight;
    key.intensity=.42+.62*light.daylight;for(const p of pools)p.intensity=12+59*light.night;glow.emissiveIntensity=.65+1.05*light.night;for(const structure of structures)structure.update();
  }
  const spawn=floor=>{const p=map.spawnPose(floor);return new THREE.Vector3(p.x,p.y,p.z)};
  lightFloor(map.entryFloor);updateLight();
  return {dispose(){for(const structure of structures)structure.dispose?.();mat.dispose()},spawn,spawnYaw:map.viewForFloor(map.entryFloor).yaw,spawnPitch:map.viewForFloor(map.entryFloor).pitch,viewForFloor:map.viewForFloor,floorHeight:map.floorHeight,walkable:map.walkable,lightFloor,updateLight,colliders,windowPosts,interactables};
}
