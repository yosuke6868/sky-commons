import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {createCityGuide,createPillarOccluder} from './city-guide-view.mjs';
import {towerCityDirections} from './city-guide.mjs';
import {MAPS} from './maps.mjs';

const setup=()=>new THREE.PerspectiveCamera(62,1.3,.06,65000);
function box(parent,mat,x,y,z,w,h,d){
  const mesh=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),mat);
  mesh.position.set(x,y,z);parent.add(mesh);return mesh;
}
function element(){
  return {
    children:[],hidden:true,offsetWidth:75,offsetHeight:20,dataset:{},style:{},
    append(...args){this.children.push(...args)},
    replaceChildren(...args){this.children=args},
  };
}
test('opaque architecture hides shaft sightlines while glass and other floors do not',()=>{
  const root=new THREE.Group(),camera=setup();
  box(root,new THREE.MeshStandardMaterial(),0,0,-6,2,3,.6);
  box(root,new THREE.MeshPhysicalMaterial({transparent:true,opacity:.07}),3,0,-6,3,3,.3);
  box(root,new THREE.MeshPhysicalMaterial({transmission:.9}),-3,0,-6,3,3,.3);
  box(root,new THREE.MeshStandardMaterial(),0,8,-6,85,2,.3);
  const occluded=createPillarOccluder(root);
  assert.equal(occluded(camera,new THREE.Vector3(0,0,-50)),true);
  assert.equal(occluded(camera,new THREE.Vector3(.97,0,-6)),true);
  assert.equal(occluded(camera,new THREE.Vector3(1.08,0,-6)),false);
  assert.equal(occluded(camera,new THREE.Vector3(3,0,-6.5)),false);
  assert.equal(occluded(camera,new THREE.Vector3(-3,0,-6.5)),false);
  assert.equal(occluded(camera,new THREE.Vector3(0,0,-4)),false);
});
test('all tower variants hide city text behind their shell, restore through glass, and leave player markers',()=>{
  const previous=globalThis.document;
  globalThis.document={createElement:element};
  try{
    for(const map of MAPS){
      const scene=new THREE.Scene(),root=new THREE.Group(),overlay=element(),camera=setup();
      const title=towerCityDirections(map)[0],point=new THREE.Vector3(title.x,(title.region==='overseas'?1580:870)+40,title.z);
      const aim=point.clone().normalize(),right=new THREE.Vector3().crossVectors(aim,new THREE.Vector3(0,1,0)).normalize();
      root.name=map.id==='osaka'?'commons-architecture':map.id+' architecture';scene.add(root);
      const wall=box(root,new THREE.MeshStandardMaterial(),0,0,0,5,8,.5);
      wall.position.copy(aim).multiplyScalar(6);wall.rotation.y=Math.atan2(aim.x,aim.z);
      const glass=box(root,new THREE.MeshPhysicalMaterial({transparent:true,opacity:.05}),0,0,0,5,8,.3);
      glass.position.copy(wall.position).addScaledVector(right,6);glass.rotation.copy(wall.rotation);
      const guide=createCityGuide(scene,map,overlay);
      const at=(x,now)=>{
        camera.position.copy(right).multiplyScalar(x);camera.lookAt(point);camera.updateMatrixWorld();
        guide.update(camera,camera.rotation.y,now,1200,800,true);
      };
      guide.setPlayerMarkers([{key:'cell',names:['player1'],point:point.clone().addScaledVector(right,4700),distance:2000}]);
      const label=overlay.children.find(node=>node.dataset.region===title.region&&node.textContent.startsWith(title.name+' ·'));
      const player=overlay.children.find(node=>node.dataset.region==='player');
      at(0,0);
      assert.ok(label.hidden,map.id+' wall');
      assert.equal(player.hidden,false,map.id+' player untouched');
      assert.equal(overlay.children.some(node=>node.className==='city-guide-hint'),false);
      at(6,60);assert.equal(label.hidden,false,map.id+' window');
      at(0,120);assert.ok(label.hidden,map.id+' wall again');
      guide.dispose();
      assert.equal(scene.getObjectByName('World city pillars'),undefined);
    }
  }finally{if(previous===undefined)delete globalThis.document;else globalThis.document=previous}
});
