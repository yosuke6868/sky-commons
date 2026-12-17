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
    if(r.gesture==='throw'){const wind=Math.sin(Math.PI*Math.min(t/.36,1)),follow=Math.sin(Math.PI*Math.max(0,(t-.27)/.73));ar=.9*wind-1.65*follow;er=-.9*wind-.52*follow}
    else if(r.gesture==='drink'){ar=-1.55*b;er=-1.05*b}
    else if(r.gesture==='reach'||r.gesture==='release'||r.gesture==='effect'){ar=-1.25*b;er=-.6*b}
  }
  const targets={armL:al,armR:ar,elbowL:el,elbowR:er,legL:s*.62-r.sit*1.4,legR:-s*.62-r.sit*1.4,kneeL:Math.max(0,-s)*.50+r.sit*1.46,kneeR:Math.max(0,s)*.50+r.sit*1.46};
  for(const [n,v] of Object.entries(targets)){if(j[n])j[n].rotation.x=smooth(j[n].rotation.x,v,dt)}
  // Actual bent legs and offset, not vertical scaling.
  return -.43*r.sit+Math.abs(s)*.025+Math.sin(r.phase*.5)*.004;
}
// Camera-relative articulated hand. Each phase has its own wrist trajectory and grip.
const relax=[.46,-.67,-.53,-.24,.18,.35],hold=[.36,-.34,-.67,-.22,.07,.78];
const reachFrames=[[0,relax],[.38,[.25,-.25,-.84,-.12,.30,.10]],[.66,[.29,-.29,-.79,-.19,.22,.78]],[1,hold]];
const throwFrames=[[0,hold],[.26,[.49,-.15,-.48,.35,-.35,.90]],[.48,[.15,-.12,-.87,-.40,.48,.05]],[.72,[.22,-.35,-.93,-.62,.40,.14]],[1,relax]];
const releaseFrames=[[0,hold],[.43,[.29,-.38,-.87,-.37,.26,.08]],[1,relax]];
const drinkFrames=[[0,hold],[.45,[.17,-.09,-.42,.35,.06,.80]],[.68,[.17,-.09,-.42,.35,.06,.80]],[1,hold]];
const effectFrames=[[0,hold],[.55,[.29,-.24,-.64,-.12,.19,.56]],[1,hold]];
export function handPose(gesture,age,held,served){
  const frames=({reach:reachFrames,throw:throwFrames,release:releaseFrames,drink:drinkFrames,effect:effectFrames})[gesture];
  if(!frames||age>=.7)return [...(held||served?hold:relax)];
  const t=clamp(age/.7,0,1);
  let i=1;while(i<frames.length-1&&t>frames[i][0])i++;
  const [ta,a]=frames[i-1],[tb,b]=frames[i],u=clamp((t-ta)/(tb-ta),0,1),w=u*u*(3-2*u);
  return a.map((v,k)=>v+(b[k]-v)*w);
}
export function createHands(camera){
  const g=new THREE.Group();g.name='first-person-hands';camera.add(g);g.visible=false;
  const wrist=new THREE.Group();g.add(wrist);
  const skin=new THREE.MeshStandardMaterial({color:0xbd8c70,roughness:.79}),sleeve=new THREE.MeshStandardMaterial({color:0x354652,roughness:.92}),cuff=new THREE.MeshStandardMaterial({color:0x243b49,roughness:.86});
  function ellipsoid(parent,x,y,z,sx,sy,sz,material=skin){
    const m=new THREE.Mesh(new THREE.SphereGeometry(1,12,10),material);m.position.set(x,y,z);m.scale.set(sx,sy,sz);parent.add(m);return m;
  }
  ellipsoid(wrist,0,.046,0,.044,.065,.023);
  ellipsoid(wrist,0,-.007,0,.032,.035,.025);
  const fingers=[];
  for(let i=0;i<4;i++){
    const x=(i-1.5)*.021,length=[.065,.079,.074,.057][i];
    const root=new THREE.Group();root.position.set(x,.089,0);wrist.add(root);
    ellipsoid(root,0,length*.28,0,.0105,length*.35,.010);
    const mid=new THREE.Group();mid.position.y=length*.54;root.add(mid);
    ellipsoid(mid,0,length*.23,0,.009,length*.29,.009);
    fingers.push({root,mid});
  }
  const thumb=new THREE.Group();thumb.position.set(-.036,.026,.003);wrist.add(thumb);thumb.rotation.z=.66;
  ellipsoid(thumb,0,.023,0,.014,.032,.013);
  const thumbTip=new THREE.Group();thumbTip.position.y=.041;thumb.add(thumbTip);ellipsoid(thumbTip,0,.014,0,.011,.022,.011);
  const arm=new THREE.Mesh(new THREE.CylinderGeometry(.044,.074,1,16),sleeve);g.add(arm);
  const band=new THREE.Mesh(new THREE.CylinderGeometry(.047,.047,.045,16),cuff);g.add(band);
  const cup=new THREE.Mesh(new THREE.CylinderGeometry(.075,.06,.12,20),new THREE.MeshStandardMaterial({color:0xe6e5de,roughness:.32}));cup.position.set(-.07,.055,-.07);wrist.add(cup);
  const elbow=new THREE.Vector3(),axis=new THREE.Vector3(),up=new THREE.Vector3(0,1,0),anchor=new THREE.Vector3();
  let last=-1,age=10,pose=[...relax],event='idle';
  return {
    itemPosition(target){anchor.set(-.080,-.020,-.075);wrist.localToWorld(anchor);return target.copy(anchor)},
    update({gesture,gestureSeq,held,served},dt){
      if(last!==gestureSeq){last=gestureSeq;age=0;event=gesture}age+=dt;
      const animated=events.has(event)&&age<.7;
      const target=handPose(animated?event:gesture,age,held,served);
      pose=pose.map((v,i)=>smooth(v,target[i],dt,27));
      const [x,y,z,rx,rz,grip]=pose;
      cup.visible=!!served;
      g.visible=!!held||cup.visible||animated;
      wrist.position.set(x,y,z);wrist.rotation.set(rx,-.30,rz);
      for(const [i,f] of fingers.entries()){f.root.rotation.x=-.18-grip*(.76+i*.055);f.mid.rotation.x=-grip*.88}
      thumb.rotation.x=-.2-grip*.66;thumbTip.rotation.x=-grip*.70;
      elbow.set(.64,-.72,-.30);axis.copy(wrist.position).sub(elbow);
      arm.position.copy(elbow).addScaledVector(axis,.5);arm.scale.y=axis.length();arm.quaternion.setFromUnitVectors(up,axis.normalize());
      band.position.copy(wrist.position).addScaledVector(axis,-.02);band.quaternion.copy(arm.quaternion);
      g.updateMatrixWorld(true);
    }
  };
}
