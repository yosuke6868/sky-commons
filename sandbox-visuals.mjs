import * as THREE from 'three';
import {PROPS} from './sandbox.mjs';
// Small stylized ceramic fragments and coffee spill; no damage to people or buildings.
export function createSandboxVisuals(scene){
  const dummy=new THREE.Object3D();
  const fragments=new THREE.InstancedMesh(new THREE.TetrahedronGeometry(.055),new THREE.MeshStandardMaterial({color:0xe0ddd4,roughness:.7}),PROPS.length*6);
  const spills=new THREE.InstancedMesh(new THREE.CircleGeometry(1,24),new THREE.MeshStandardMaterial({color:0x513021,roughness:.39,transparent:true,opacity:.87,depthWrite:false}),PROPS.length*4);
  for(const [mesh,name] of [[fragments,'fragments'],[spills,'coffee-spills']]){mesh.frustumCulled=false;mesh.count=0;mesh.name='sandbox-'+name;scene.add(mesh)}
  function update(states){
    let n=0,k=0;
    for(const [i,p] of PROPS.entries()){
      const s=states[p.id];if(!s||s.inactive||!s.broken)continue;
      for(let j=0;j<6;j++){
        const a=j*2.399+i;dummy.position.set(s.x+Math.cos(a)*(.08+.026*j),s.y+.035,s.z+Math.sin(a)*(.08+.026*j));dummy.rotation.set(a,.3*j,j);dummy.scale.set(1,.65,.9);dummy.updateMatrix();fragments.setMatrixAt(n++,dummy.matrix);
      }
      if(!s.drunk)for(let j=0;j<4;j++){
        const a=i+j*2.399,rr=j===0?0:.12+.045*j;
        dummy.position.set(s.x+Math.cos(a)*rr,s.y+.006,s.z+Math.sin(a)*rr);dummy.rotation.set(-Math.PI/2,0,a);dummy.scale.set(j===0?.19:.065,j===0?.13:.043,1);dummy.updateMatrix();spills.setMatrixAt(k++,dummy.matrix);
      }
    }
    fragments.count=n;spills.count=k;
    for(const obj of [fragments,spills])obj.instanceMatrix.needsUpdate=true;
  }
  return {update};
}
