import * as THREE from 'three';
const rigs=new WeakMap();
const smooth=(a,b,dt,speed=14)=>a+(b-a)*(1-Math.exp(-Math.max(dt,0)*speed));
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
function rig(g){
  let r=rigs.get(g);if(r)return r;
  const names=['armL','armR','elbowL','elbowR','legL','legR','kneeL','kneeR'];
  r={joints:Object.fromEntries(names.map(n=>[n,g.getObjectByName(n)])),phase:0,seq:-1,gesture:'idle',eventAge:10,sit:0};rigs.set(g,r);return r;
}
const events=new Set(['reach','release','throw','drink','effect','stand']);
export function animatePerson(g,{gesture='idle',gestureSeq=0,seated=false,speed=0}={},dt=.016){
  const r=rig(g),j=r.joints;
  if(r.seq!==gestureSeq){r.seq=gestureSeq;r.gesture=gesture;r.eventAge=0}
  r.eventAge+=dt;r.sit=smooth(r.sit,seated?1:0,dt,10);r.phase+=dt*(3+Math.min(speed,4)*2.4);
  const walk=clamp(speed/2.2,0,1)*(1-r.sit),s=Math.sin(r.phase)*walk;
  let al=-s*.58,ar=s*.58,el=-.10,er=-.10;
  if(gesture==='hold'){ar=-.95;er=-.65}
  if(events.has(r.gesture)&&r.eventAge<.7){
    const t=r.eventAge/.7,b=Math.sin(Math.PI*t);
    if(r.gesture==='throw'){ar=t<.35?1.08*b:-1.65*b;er=-.95*b}
    else if(r.gesture==='drink'){ar=-1.55*b;er=-1.05*b}
    else if(r.gesture==='reach'||r.gesture==='release'||r.gesture==='effect'){ar=-1.25*b;er=-.6*b}
  }
  const targets={armL:al,armR:ar,elbowL:el,elbowR:er,legL:s*.62-r.sit*1.4,legR:-s*.62-r.sit*1.4,kneeL:Math.max(0,-s)*.50+r.sit*1.46,kneeR:Math.max(0,s)*.50+r.sit*1.46};
  for(const [n,v] of Object.entries(targets)){if(j[n])j[n].rotation.x=smooth(j[n].rotation.x,v,dt)}
  // Actual bent legs and offset, not vertical scaling.
  return -.43*r.sit+Math.abs(s)*.025+Math.sin(r.phase*.5)*.004;
}
export function createHands(camera){
  const g=new THREE.Group();g.name='first-person-hands';camera.add(g);g.visible=false;
  const skin=new THREE.MeshStandardMaterial({color:0xb98262,roughness:.85});
  const sleeve=new THREE.MeshStandardMaterial({color:0x354652,roughness:.88});
  const arm=new THREE.Mesh(new THREE.CapsuleGeometry(.052,.25,4,10),sleeve);arm.position.set(.04,-.09,.10);arm.rotation.x=-.72;g.add(arm);
  const hand=new THREE.Mesh(new THREE.SphereGeometry(1,12,10),skin);hand.scale.set(.065,.078,.042);hand.position.set(.04,.045,-.025);g.add(hand);
  const cup=new THREE.Mesh(new THREE.CylinderGeometry(.075,.06,.12,16),new THREE.MeshStandardMaterial({color:0xe6e5de,roughness:.32}));cup.position.set(.04,.115,-.025);g.add(cup);
  let last=-1,age=10;
  return {update({gesture,gestureSeq,held,served},dt){
    if(last!==gestureSeq){last=gestureSeq;age=0}age+=dt;
    const b=events.has(gesture)&&age<.7?Math.sin(Math.PI*age/.7):0;
    cup.visible=!!served||(gesture==='drink'&&b>.02);g.visible=!!held||cup.visible||b>.02;
    if(!g.visible)return;
    g.position.set(.23,.0,-.69);g.position.y=-.31+.15*b;g.rotation.x=gesture==='throw'?-.65*b:-.22*b;g.rotation.z=-.15-.15*b;
  }};
}
