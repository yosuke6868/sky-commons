// Existing player gait only: no first-person hands or item/seat actions.
const rigs=new WeakMap();
const smooth=(a,b,dt)=>a+(b-a)*(1-Math.exp(-Math.max(dt,0)*14));
export function animatePerson(person,speed=0,dt=.016){
  let r=rigs.get(person);
  if(!r){r={phase:0,walk:0,joints:Object.fromEntries(['armL','armR','elbowL','elbowR','legL','legR','kneeL','kneeR'].map(n=>[n,person.getObjectByName(n)]))};rigs.set(person,r)}
  r.phase+=dt*(3+Math.min(speed,4)*2.4);
  r.walk=smooth(r.walk,Math.max(0,Math.min(speed/2.2,1)),dt);
  const s=Math.sin(r.phase)*r.walk;
  const targets={armL:-s*.58,armR:s*.58,elbowL:-.10,elbowR:-.10,legL:s*.62,legR:-s*.62,kneeL:Math.max(0,-s)*.5,kneeR:Math.max(0,s)*.5};
  for(const [n,v] of Object.entries(targets))if(r.joints[n])r.joints[n].rotation.x=smooth(r.joints[n].rotation.x,v,dt);
  return Math.abs(s)*.025;
}
